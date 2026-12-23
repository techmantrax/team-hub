import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/http/errors";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel } from "@/server/projects/project.model";
import { createProject, type Project } from "@/server/projects/projects.service";
import { MAX_CONTENT_BYTES, validateContent } from "@/server/wiki/content";
import { getWikiPageModel, getWikiPageVersionModel } from "@/server/wiki/wiki.model";
import {
  LOCK_MINUTES,
  acquireLock,
  breakLock,
  createPage,
  deletePage,
  getPage,
  getTree,
  getVersion,
  listDeletedPages,
  listVersions,
  releaseLock,
  restorePage,
  restoreVersion,
  savePage,
} from "@/server/wiki/wiki.service";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let admin: Person;
let alice: Person;
let bob: Person;
let project: Project;

beforeEach(async () => {
  await (await getPersonModel()).deleteMany({});
  await (await getProjectModel()).deleteMany({});
  await (await getWikiPageModel()).deleteMany({});
  await (await getWikiPageVersionModel()).deleteMany({});
  admin = await recordSignIn({ githubId: 1, login: "boss", name: null, avatarUrl: null, authUserId: "a1", isBootstrapAdmin: true });
  alice = await recordSignIn({ githubId: 2, login: "alice", name: null, avatarUrl: null, authUserId: "a2", isBootstrapAdmin: false });
  bob = await recordSignIn({ githubId: 3, login: "bob", name: null, avatarUrl: null, authUserId: "a3", isBootstrapAdmin: false });
  project = await createProject(admin, { name: "Website" });
});

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const later = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000);

async function codeOf(promise: Promise<unknown>): Promise<[number, string] | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return [error.status, error.code];
    throw error;
  }
  return undefined;
}

describe("content check", () => {
  it("accepts editor content, as an object or a JSON string", () => {
    expect(validateContent(doc("Hello")).type).toBe("doc");
    expect(validateContent(JSON.stringify(doc("Hi"))).type).toBe("doc");
  });

  it("refuses unknown nodes, non-docs, unsafe links and oversized pages", () => {
    expect(() => validateContent({ type: "doc", content: [{ type: "iframe" }] })).toThrow(AppError);
    expect(() => validateContent({ type: "paragraph" })).toThrow(AppError);
    expect(() => validateContent("not json")).toThrow(AppError);
    const evil = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }],
    };
    expect(() => validateContent(evil)).toThrow(/Links must start/);
    expect(() => validateContent(doc("x".repeat(MAX_CONTENT_BYTES)))).toThrow(/too large/);
  });
});

describe("pages and tree", () => {
  it("creates pages under parents and builds the tree, siblings by title", async () => {
    const guide = await createPage(alice, project.id, { title: "Guide" });
    await createPage(alice, project.id, { title: "Setup", parentId: guide });
    await createPage(alice, project.id, { title: "Deploy", parentId: guide });
    await createPage(alice, project.id, { title: "About" });
    const tree = await getTree(bob, project.id);
    expect(tree.map((n) => n.title)).toEqual(["About", "Guide"]);
    expect(tree[1].children.map((n) => n.title)).toEqual(["Deploy", "Setup"]);
    expect((await listVersions(bob, project.id, guide))[0]).toMatchObject({ version: 1, note: "Created", savedByLogin: "alice" });
  });

  it("refuses a parent from another project and a blank title", async () => {
    const other = await createProject(admin, { name: "Other" });
    const foreign = await createPage(alice, other.id, { title: "Elsewhere" });
    expect(await codeOf(createPage(alice, project.id, { title: "Child", parentId: foreign }))).toEqual([404, "NOT_FOUND"]);
    await expect(createPage(alice, project.id, { title: "  " })).rejects.toMatchObject({ status: 400, field: "title" });
  });
});

describe("edit lock", () => {
  it("lets one person edit at a time and names who holds it", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    await expect(acquireLock(bob, project.id, page)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("alice") });
    expect((await getPage(bob, project.id, page)).lock?.login).toBe("alice");
  });

  it("frees an expired lock for someone else", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    await expect(acquireLock(bob, project.id, page, later(LOCK_MINUTES + 1))).resolves.toBeDefined();
  });

  it("only releases for the session holding the latest token", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    const first = await acquireLock(alice, project.id, page);
    const second = await acquireLock(alice, project.id, page);
    await releaseLock(alice, project.id, page, first.token);
    expect((await getPage(alice, project.id, page)).lock?.login).toBe("alice");
    await releaseLock(alice, project.id, page, second.token);
    expect((await getPage(alice, project.id, page)).lock).toBeNull();
  });

  it("lets only admins break someone's lock", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    expect(await codeOf(breakLock(bob, project.id, page))).toEqual([403, "FORBIDDEN"]);
    await breakLock(admin, project.id, page);
    await expect(acquireLock(bob, project.id, page)).resolves.toBeDefined();
  });
});

describe("saving and history", () => {
  it("saves a new version while holding the lock", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    expect(await savePage(alice, project.id, page, { title: "Meeting notes", content: doc("Agenda"), baseVersion: 1 })).toEqual({ version: 2 });
    const saved = await getPage(bob, project.id, page);
    expect(saved).toMatchObject({ title: "Meeting notes", currentVersion: 2, lastEditedByLogin: "alice" });
    expect((await getVersion(bob, project.id, page, 1)).title).toBe("Notes");
  });

  it("refuses a save without the lock, after losing it, or from a stale version", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    expect(await codeOf(savePage(alice, project.id, page, { title: "x", content: doc("x"), baseVersion: 1 }))).toEqual([409, "LOCK_LOST"]);

    await acquireLock(alice, project.id, page);
    await acquireLock(bob, project.id, page, later(LOCK_MINUTES + 1));
    expect(await codeOf(savePage(alice, project.id, page, { title: "x", content: doc("x"), baseVersion: 1 }, undefined, later(LOCK_MINUTES + 1)))).toEqual([
      409,
      "LOCK_LOST",
    ]);

    await savePage(bob, project.id, page, { title: "Bob's", content: doc("b"), baseVersion: 1 }, undefined, later(LOCK_MINUTES + 1));
    expect(
      await codeOf(savePage(bob, project.id, page, { title: "again", content: doc("c"), baseVersion: 1 }, undefined, later(LOCK_MINUTES + 1))),
    ).toEqual([409, "VERSION_CONFLICT"]);
  });

  it("accepts the page as a JSON string, the way the editor sends it", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    const heading = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] }] };
    await savePage(alice, project.id, page, { title: "Notes", content: JSON.stringify(heading), baseVersion: 1 });
    expect((await getPage(bob, project.id, page)).content).toEqual(heading);
  });

  it("refuses invalid content on save", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    expect(await codeOf(savePage(alice, project.id, page, { title: "x", content: { type: "doc", content: [{ type: "script" }] }, baseVersion: 1 }))).toEqual([
      400,
      "INVALID_CONTENT",
    ]);
  });

  it("restores an old version as a new one, never rewriting history", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    await savePage(alice, project.id, page, { title: "Draft", content: doc("first"), baseVersion: 1 });
    await savePage(alice, project.id, page, { title: "Final", content: doc("second"), baseVersion: 2 });
    const { token } = await acquireLock(alice, project.id, page);
    await releaseLock(alice, project.id, page, token);

    expect(await restoreVersion(bob, project.id, page, 2)).toEqual({ version: 4 });
    const versions = await listVersions(bob, project.id, page);
    expect(versions.map((v) => [v.version, v.title])).toEqual([
      [4, "Draft"],
      [3, "Final"],
      [2, "Draft"],
      [1, "Notes"],
    ]);
    expect(versions[0].note).toBe("Restored from version 2");
  });

  it("won't restore while someone else is editing", async () => {
    const page = await createPage(alice, project.id, { title: "Notes" });
    await acquireLock(alice, project.id, page);
    expect(await codeOf(restoreVersion(bob, project.id, page, 1))).toEqual([409, "PAGE_LOCKED"]);
  });
});

describe("delete and trash", () => {
  it("refuses to delete a page with sub-pages or one someone is editing", async () => {
    const parent = await createPage(alice, project.id, { title: "Guide" });
    const child = await createPage(alice, project.id, { title: "Setup", parentId: parent });
    expect(await codeOf(deletePage(alice, project.id, parent))).toEqual([409, "HAS_CHILDREN"]);
    await acquireLock(bob, project.id, child);
    expect(await codeOf(deletePage(alice, project.id, child))).toEqual([409, "PAGE_LOCKED"]);
  });

  it("hides deleted pages; admins see the trash and restore, to the top level if the parent is gone", async () => {
    const parent = await createPage(alice, project.id, { title: "Guide" });
    const child = await createPage(alice, project.id, { title: "Setup", parentId: parent });
    await deletePage(alice, project.id, child);
    await deletePage(alice, project.id, parent);
    expect(await getTree(bob, project.id)).toEqual([]);
    expect(await codeOf(getPage(bob, project.id, child))).toEqual([404, "NOT_FOUND"]);
    expect(await codeOf(listDeletedPages(bob, project.id))).toEqual([403, "FORBIDDEN"]);
    expect((await listDeletedPages(admin, project.id)).map((p) => p.title).sort()).toEqual(["Guide", "Setup"]);

    await restorePage(admin, project.id, child);
    expect((await getTree(bob, project.id)).map((n) => n.title)).toEqual(["Setup"]);
    expect((await getPage(bob, project.id, child)).parentId).toBeNull();
  });
});
