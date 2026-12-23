import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/http/errors";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import {
  createProject,
  linkRepo,
  listAvailableRepos,
  listProjectRepos,
  listProjects,
  setProjectArchived,
  slugify,
  unlinkRepo,
  updateProject,
} from "@/server/projects/projects.service";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { FakeGitHub, httpError, repo } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let admin: Person;
let member: Person;
let gh: FakeGitHub;

beforeEach(async () => {
  await (await getPersonModel()).deleteMany({});
  await (await getProjectModel()).deleteMany({});
  await (await getRepoModel()).deleteMany({});
  await (await getSyncEventModel()).deleteMany({});
  admin = await recordSignIn({ githubId: 1, login: "boss", name: null, avatarUrl: null, authUserId: "a1", isBootstrapAdmin: true });
  member = await recordSignIn({ githubId: 2, login: "dev1", name: null, avatarUrl: null, authUserId: "a2", isBootstrapAdmin: false });
  gh = new FakeGitHub();
  gh.repos = [repo(100, "web"), repo(101, "api")];
});

async function codeOf(promise: Promise<unknown>): Promise<[number, string] | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return [error.status, error.code];
    throw error;
  }
  return undefined;
}

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("  IMIS — Phase 2!  ")).toBe("imis-phase-2");
    expect(slugify("!!!")).toBe("project");
  });
});

describe("projects", () => {
  it("lets an admin create a project with a unique slug", async () => {
    const first = await createProject(admin, { name: "Website", description: "Public site" });
    const second = await createProject(admin, { name: "Website" });
    expect(first.slug).toBe("website");
    expect(second.slug).toBe("website-2");
    expect((await listProjects(member)).map((p) => p.name)).toEqual(["Website", "Website"]);
  });

  it("refuses members (403) and bad input (400 with the field)", async () => {
    expect(await codeOf(createProject(member, { name: "Nope" }))).toEqual([403, "FORBIDDEN"]);
    await expect(createProject(admin, { name: "x" })).rejects.toMatchObject({ status: 400, field: "name" });
  });

  it("updates and archives; archived projects leave the default list", async () => {
    const project = await createProject(admin, { name: "Website" });
    await updateProject(admin, project.id, { name: "Website v2", description: "New" });
    await setProjectArchived(admin, project.id, true);
    expect(await listProjects(member)).toHaveLength(0);
    const all = await listProjects(member, { includeArchived: true });
    expect(all[0]).toMatchObject({ name: "Website v2", archived: true });
    expect(await codeOf(updateProject(admin, "nope", { name: "Whatever" }))).toEqual([404, "NOT_FOUND"]);
  });
});

describe("repos", () => {
  it("links a repo and creates the three status labels in it", async () => {
    const project = await createProject(admin, { name: "Website" });
    const linked = await linkRepo(admin, project.id, 100, gh);
    expect(linked).toMatchObject({ fullName: "acme/web", projectId: project.id, labelsReady: true });
    expect([...(gh.labels.get("acme/web") ?? [])]).toEqual(["status: todo", "status: in-progress", "status: review"]);
    expect((await listProjectRepos(member, project.id)).map((r) => r.fullName)).toEqual(["acme/web"]);
  });

  it("is safe to link twice (labels already there)", async () => {
    const project = await createProject(admin, { name: "Website" });
    await linkRepo(admin, project.id, 100, gh);
    const again = await linkRepo(admin, project.id, 100, gh);
    expect(again.labelsReady).toBe(true);
    const events = await (await getSyncEventModel()).find({ kind: "labels" }).sort({ createdAt: 1 }).lean();
    expect(events[1].message).toContain("0 created, 3 already there");
  });

  it("refuses a repo the app cannot see (404) and one linked elsewhere (409)", async () => {
    const website = await createProject(admin, { name: "Website" });
    const other = await createProject(admin, { name: "Other" });
    expect(await codeOf(linkRepo(admin, website.id, 999, gh))).toEqual([404, "REPO_NOT_VISIBLE"]);
    await linkRepo(admin, website.id, 100, gh);
    expect(await codeOf(linkRepo(admin, other.id, 100, gh))).toEqual([409, "REPO_ALREADY_LINKED"]);
    expect(await codeOf(linkRepo(member, website.id, 101, gh))).toEqual([403, "FORBIDDEN"]);
  });

  it("keeps the link when labels fail, and logs the failure", async () => {
    const project = await createProject(admin, { name: "Website" });
    gh.failNext.ensureLabel = httpError(403, "Resource not accessible by integration");
    const linked = await linkRepo(admin, project.id, 100, gh);
    expect(linked.labelsReady).toBe(false);
    const failed = await (await getSyncEventModel()).findOne({ kind: "labels", status: "failed" }).lean();
    expect(failed?.error).toContain("HTTP 403");
  });

  it("lists available repos with where each is linked", async () => {
    const project = await createProject(admin, { name: "Website" });
    await linkRepo(admin, project.id, 100, gh);
    const available = await listAvailableRepos(admin, gh);
    expect(available.map((r) => [r.fullName, r.linkedProjectId])).toEqual([
      ["acme/api", null],
      ["acme/web", project.id],
    ]);
  });

  it("unlinks; then the repo can go to another project", async () => {
    const website = await createProject(admin, { name: "Website" });
    const other = await createProject(admin, { name: "Other" });
    const linked = await linkRepo(admin, website.id, 100, gh);
    await unlinkRepo(admin, website.id, linked.id);
    expect(await listProjectRepos(admin, website.id)).toHaveLength(0);
    expect((await linkRepo(admin, other.id, 100, gh)).projectId).toBe(other.id);
    expect(await codeOf(unlinkRepo(admin, website.id, linked.id))).toEqual([404, "NOT_FOUND"]);
  });
});
