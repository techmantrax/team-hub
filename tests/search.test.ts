import { beforeEach, describe, expect, it } from "vitest";
import { getDocumentModel } from "@/server/docs/document.model";
import { applyIssue } from "@/server/issues/apply";
import { getIssueModel } from "@/server/issues/issue.model";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { createProject, linkRepo, setProjectArchived, type Project } from "@/server/projects/projects.service";
import { search, searchWords, snippetOf } from "@/server/search/search.service";
import { getWikiPageModel } from "@/server/wiki/wiki.model";
import { createPage } from "@/server/wiki/wiki.service";
import { FakeGitHub, ghIssue, repo } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let admin: Person;
let project: Project;

beforeEach(async () => {
  for (const get of [getPersonModel, getProjectModel, getRepoModel, getIssueModel, getWikiPageModel, getDocumentModel] as const) {
    await (await (get as () => Promise<{ deleteMany: (f: object) => Promise<unknown> }>)()).deleteMany({});
  }
  admin = await recordSignIn({
    githubId: 1,
    login: "boss",
    name: "Priya Rao",
    avatarUrl: null,
    authUserId: "a1",
    isBootstrapAdmin: true,
  });
  const gh = new FakeGitHub();
  gh.repos = [repo(100, "web")];
  project = await createProject(admin, { name: "Website", description: "The public login site" });
  const web = await linkRepo(admin, project.id, 100, gh);
  const ref = { id: web.id, projectId: project.id };
  await applyIssue(ref, ghIssue(1, 12, { title: "Login fails on Safari", body: "Cookie is dropped after redirect" }));
  await applyIssue(ref, ghIssue(2, 13, { title: "Footer spacing", body: "On the login page the footer overlaps" }));
  await applyIssue(ref, ghIssue(3, 14, { title: "Dark mode" }));
  const pageId = await createPage(admin, project.id, { title: "Release checklist" });
  // A page saved before search existed: no plain text yet, filled by the first search.
  await (
    await getWikiPageModel()
  ).updateOne(
    { _id: pageId },
    {
      $set: {
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Rotate the login secrets" }] }] },
      },
      $unset: { searchText: 1 },
    },
  );
  await (await getDocumentModel()).create({ projectId: project.id, title: "Q1 roadmap", description: "Login revamp plan" });
});

describe("search", () => {
  it("finds every kind of thing, title matches first", async () => {
    const r = await search(admin, "login");
    expect(r.groups.issues.map((h) => h.title)).toEqual(["Login fails on Safari", "Footer spacing"]);
    expect(r.groups.issues[1].snippet).toContain("login page");
    expect(r.groups.issues[0]).toMatchObject({ ref: "web#12", href: expect.stringMatching(/^\/projects\/website\/issues\//) });
    expect(r.groups.projects.map((h) => h.title)).toEqual(["Website"]);
    expect(r.groups.wiki.map((h) => h.snippet)).toEqual(["Rotate the login secrets"]);
    expect(r.groups.documents.map((h) => h.title)).toEqual(["Q1 roadmap"]);
  });

  it("needs every word, matches #numbers and people", async () => {
    expect((await search(admin, "login safari")).groups.issues.map((h) => h.title)).toEqual(["Login fails on Safari"]);
    expect((await search(admin, "#14")).groups.issues.map((h) => h.title)).toEqual(["Dark mode"]);
    expect((await search(admin, "priya")).groups.people.map((h) => h.ref)).toEqual(["@boss"]);
    expect((await search(admin, "a.*b")).groups.issues).toEqual([]);
  });

  it("can be narrowed to one type, and leaves archived projects out", async () => {
    const onlyWiki = await search(admin, "login", "wiki");
    expect(onlyWiki.groups.issues).toEqual([]);
    expect(onlyWiki.groups.wiki).toHaveLength(1);
    await setProjectArchived(admin, project.id, true);
    const after = await search(admin, "login");
    expect(after.groups.issues).toEqual([]);
    expect(after.groups.wiki).toEqual([]);
  });

  it("returns nothing for an empty query and refuses inactive people", async () => {
    expect((await search(admin, "   ")).words).toEqual([]);
    await expect(search({ ...admin, isActive: false }, "x")).rejects.toMatchObject({ status: 403 });
  });
});

describe("helpers", () => {
  it("splits words, drops repeats, caps at five", () => {
    expect(searchWords("  Login  login SAFARI a b c d ")).toEqual(["login", "safari", "a", "b", "c"]);
  });

  it("cuts a snippet around the first match", () => {
    const text = `${"x ".repeat(60)}the login button ${"y ".repeat(80)}`;
    const s = snippetOf(text, ["login"])!;
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s).toContain("login button");
    expect(snippetOf("nothing here", ["login"])).toBeNull();
  });
});
