import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/mongo";
import { getDocumentModel } from "@/server/docs/document.model";
import { clearLocalUploadsForTests, createLocalStorage } from "@/server/docs/storage";
import { resetEnvCacheForTests } from "@/server/config/env";
import { DEMO_MEMBERS } from "@/server/github/demo-data";
import { DEMO_COLLECTION, createDemoGateway } from "@/server/github/demo-gateway";
import { getGitHubConnection, type GitHubConnection } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { addComment, createIssue, getBoard, listMyOpenIssues, moveIssue, setAssignees } from "@/server/issues/issues.service";
import { getPersonModel } from "@/server/people/person.model";
import { ensureDevAdmin, recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { createProject, linkRepo } from "@/server/projects/projects.service";
import { importRepo } from "@/server/sync/import";
import { getWikiPageModel } from "@/server/wiki/wiki.model";
import { isDemoWorkspaceLoaded, loadDemoWorkspace, removeDemoWorkspace } from "@/server/workspace/demo";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

const original = { ...process.env };
function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetEnvCacheForTests();
}
const NO_APP = { GITHUB_APP_ID: undefined, GITHUB_APP_PRIVATE_KEY: undefined, GITHUB_ORG: undefined };

async function code(promise: Promise<unknown>): Promise<[number, string] | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return [error.status, error.code];
    throw error;
  }
  return undefined;
}

let admin: Person;
let member: Person;

beforeEach(async () => {
  const db = getDb();
  for (const name of [
    "people",
    "projects",
    "repos",
    "issues",
    "issue_comments",
    "wiki_pages",
    "wiki_page_versions",
    "documents",
    "document_versions",
    "sync_events",
    DEMO_COLLECTION,
    "demo_state",
  ]) {
    await db.collection(name).deleteMany({});
  }
  await getPersonModel();
  admin = await recordSignIn({
    githubId: 1,
    login: "boss",
    name: "Boss",
    avatarUrl: null,
    authUserId: "a1",
    isBootstrapAdmin: true,
  });
  member = await recordSignIn({
    githubId: 2,
    login: "dev1",
    name: null,
    avatarUrl: null,
    authUserId: "a2",
    isBootstrapAdmin: false,
  });
});

afterEach(() => {
  process.env = { ...original };
  resetEnvCacheForTests();
});

afterAll(async () => {
  await clearLocalUploadsForTests();
});

describe("getGitHubConnection", () => {
  it("uses demo GitHub when DEMO_MODE is on and no GitHub App is configured", () => {
    setEnv({ ...NO_APP, DEMO_MODE: "true", VERCEL_ENV: undefined });
    const connection = getGitHubConnection();
    expect(connection).toMatchObject({ connected: true, demo: true });
  });

  it("never uses demo GitHub on Vercel production", () => {
    setEnv({ ...NO_APP, DEMO_MODE: "true", VERCEL_ENV: "production", BLOB_READ_WRITE_TOKEN: "x" });
    expect(getGitHubConnection()).toMatchObject({ connected: false });
  });

  it("prefers the real GitHub App when it is configured", () => {
    setEnv({ GITHUB_APP_ID: "1", GITHUB_APP_PRIVATE_KEY: "key", GITHUB_ORG: "acme", DEMO_MODE: "true" });
    expect(getGitHubConnection()).toMatchObject({ connected: true, demo: false });
  });

  it("is not connected without the app or demo mode", () => {
    setEnv({ ...NO_APP, DEMO_MODE: undefined });
    expect(getGitHubConnection()).toMatchObject({
      connected: false,
      missing: ["GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_ORG"],
    });
  });
});

describe("demo GitHub gateway", () => {
  it("seeds a repo once, even when many requests ask at the same time", async () => {
    const gh = createDemoGateway();
    const pages = await Promise.all(Array.from({ length: 5 }, () => gh.listIssuesPage("mantra-demo", "website", 1)));
    expect(pages.every((p) => p.items.length === 7)).toBe(true);
    expect(await getDb().collection(DEMO_COLLECTION).countDocuments({ kind: "issue", repo: "mantra-demo/website" })).toBe(7);
  });

  it("answers 404 for repos that are not part of the demo", async () => {
    const gh = createDemoGateway();
    await expect(gh.getIssue("mantra-demo", "nope", 1)).rejects.toMatchObject({ status: 404 });
  });

  it("runs the whole issue flow: link, import, move, close, reopen, create, comment", async () => {
    const gh = createDemoGateway({ meLogin: "dev-admin" });
    const project = await createProject(admin, { name: "Website" });
    const repo = await linkRepo(admin, project.id, 990001, gh);
    const result = await importRepo(repo.id, gh, { actor: admin.id });
    expect(result.issues.created).toBe(7);
    expect(result.comments.created).toBe(3);

    const board = await getBoard(member, project.id);
    expect(board.in_progress.map((c) => c.number)).toEqual([41]);
    expect(board.review.map((c) => c.number)).toEqual([35]);
    expect(board.done.map((c) => c.number)).toEqual([27]);
    const issue44 = board.todo.find((c) => c.number === 44)!;

    await moveIssue(member, gh, project.id, issue44.id, "review");
    expect(await (await getIssueModel()).findById(issue44.id).lean()).toMatchObject({ column: "review" });
    const onDemoGitHub = await gh.getIssue("mantra-demo", "website", 44);
    expect(onDemoGitHub.labels).toEqual(expect.arrayContaining([expect.objectContaining({ name: "status: review" })]));

    await moveIssue(member, gh, project.id, issue44.id, "done");
    expect(await gh.getIssue("mantra-demo", "website", 44)).toMatchObject({ state: "closed" });
    await moveIssue(member, gh, project.id, issue44.id, "todo");
    const reopened = await gh.getIssue("mantra-demo", "website", 44);
    expect(reopened.state).toBe("open");
    expect(reopened.labels.map((l) => (typeof l === "string" ? l : l.name))).not.toContain("status: review");

    const createdId = await createIssue(member, gh, project.id, {
      repoId: repo.id,
      title: "Demo created issue",
      column: "in_progress",
    });
    const created = await (await getIssueModel()).findById(createdId).lean();
    expect(created).toMatchObject({ number: 48, column: "in_progress" });

    await addComment(member, gh, project.id, createdId, "First comment");
    expect(await (await getCommentModel()).countDocuments({ repoId: repo.id, issueNumber: 48 })).toBe(1);

    await setAssignees(member, gh, project.id, createdId, ["asha-rao"]);
    expect((await (await getIssueModel()).findById(createdId).lean())?.assignees.map((a) => a.login)).toEqual(["asha-rao"]);
  });

  it("refuses unknown assignees the way GitHub does, so nothing is saved", async () => {
    const gh = createDemoGateway();
    const project = await createProject(admin, { name: "Website" });
    const repo = await linkRepo(admin, project.id, 990001, gh);
    await importRepo(repo.id, gh, { actor: admin.id });
    const issue = (await getBoard(member, project.id)).todo[0];
    expect(await code(setAssignees(member, gh, project.id, issue.id, ["stranger"]))).toEqual([502, "GITHUB_WRITE_FAILED"]);
  });

  it("assigns sample issues to the bypass user, so Overview has work to show", async () => {
    const gh = createDemoGateway({ meLogin: "dev-admin" });
    const me = await ensureDevAdmin("dev-admin");
    const project = await createProject(admin, { name: "Website" });
    const repo = await linkRepo(admin, project.id, 990001, gh);
    await importRepo(repo.id, gh, { actor: admin.id });
    expect((await listMyOpenIssues(me)).map((i) => i.number).sort()).toEqual([30, 41, 44]);
  });
});

describe("demo workspace", () => {
  const demoConnection = (): GitHubConnection => ({ connected: true, demo: true, gateway: createDemoGateway() });

  it("loads projects, repos, issues, people, wiki pages and a document", async () => {
    const result = await loadDemoWorkspace(admin, demoConnection(), createLocalStorage());
    expect(result.projects).toBe(2);
    expect(result.issues).toBe(16);
    expect(await isDemoWorkspaceLoaded()).toBe(true);
    expect(await (await getProjectModel()).countDocuments()).toBe(2);
    expect(await (await getRepoModel()).countDocuments()).toBe(3);
    expect(await (await getWikiPageModel()).countDocuments()).toBe(3);
    expect(await (await getDocumentModel()).countDocuments()).toBe(1);
    expect(await (await getPersonModel()).countDocuments({ githubId: { $in: DEMO_MEMBERS.map((m) => m.id) } })).toBe(4);
  });

  it("can't be loaded twice, by members, or outside demo mode", async () => {
    expect(await code(loadDemoWorkspace(member, demoConnection(), createLocalStorage()))).toEqual([403, "FORBIDDEN"]);
    const real: GitHubConnection = { connected: true, demo: false, gateway: createDemoGateway() };
    expect(await code(loadDemoWorkspace(admin, real, createLocalStorage()))).toEqual([409, "NOT_DEMO_MODE"]);
    await loadDemoWorkspace(admin, demoConnection(), createLocalStorage());
    expect(await code(loadDemoWorkspace(admin, demoConnection(), createLocalStorage()))).toEqual([409, "DEMO_LOADED"]);
  });

  it("removes only what it loaded", async () => {
    const mine = await createProject(admin, { name: "Real project" });
    await loadDemoWorkspace(admin, demoConnection(), createLocalStorage());
    expect(await code(removeDemoWorkspace(member, demoConnection()))).toEqual([403, "FORBIDDEN"]);
    const removed = await removeDemoWorkspace(admin, demoConnection());
    expect(removed.projects).toBe(2);
    expect((await (await getProjectModel()).find().lean()).map((p) => p._id.toString())).toEqual([mine.id]);
    for (const count of [
      await (await getRepoModel()).countDocuments(),
      await (await getIssueModel()).countDocuments(),
      await (await getWikiPageModel()).countDocuments(),
      await (await getDocumentModel()).countDocuments(),
      await (await getPersonModel()).countDocuments({ githubId: { $in: DEMO_MEMBERS.map((m) => m.id) } }),
      await getDb().collection(DEMO_COLLECTION).countDocuments(),
    ]) {
      expect(count).toBe(0);
    }
    expect(await (await getPersonModel()).countDocuments({ login: { $in: ["boss", "dev1"] } })).toBe(2);
    expect(await isDemoWorkspaceLoaded()).toBe(false);
  });
});
