import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/http/errors";
import { applyIssue } from "@/server/issues/apply";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import {
  addComment,
  createIssue,
  editIssue,
  getBoard,
  getIssueDetail,
  getWorkload,
  listMyOpenIssues,
  moveIssue,
  setAssignees,
} from "@/server/issues/issues.service";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { createProject, linkRepo, setProjectArchived, unlinkRepo, type Project, type Repo } from "@/server/projects/projects.service";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { FakeGitHub, ghIssue, httpError, repo } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let admin: Person;
let member: Person;
let gh: FakeGitHub;
let project: Project;
let web: Repo;

beforeEach(async () => {
  await (await getPersonModel()).deleteMany({});
  await (await getProjectModel()).deleteMany({});
  await (await getRepoModel()).deleteMany({});
  await (await getIssueModel()).deleteMany({});
  await (await getCommentModel()).deleteMany({});
  await (await getSyncEventModel()).deleteMany({});
  admin = await recordSignIn({ githubId: 1, login: "boss", name: "The Boss", avatarUrl: null, authUserId: "a1", isBootstrapAdmin: true });
  member = await recordSignIn({ githubId: 2, login: "dev1", name: null, avatarUrl: null, authUserId: "a2", isBootstrapAdmin: false });
  gh = new FakeGitHub();
  gh.repos = [repo(100, "web"), repo(101, "api")];
  gh.members = [
    { id: 1, login: "boss", avatarUrl: null },
    { id: 2, login: "dev1", avatarUrl: null },
  ];
  project = await createProject(admin, { name: "Website" });
  web = await linkRepo(admin, project.id, 100, gh);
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

async function stored(issueId: string) {
  return (await getIssueModel()).findById(issueId).lean();
}

describe("createIssue", () => {
  it("creates on GitHub first, with the column label and who wrote it, then shows on the board", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Fix header", body: "It wobbles", column: "in_progress" });
    const onGitHub = gh.issues.get("acme/web")![0];
    expect(onGitHub.labels).toEqual([{ name: "status: in-progress", color: "ededed" }]);
    expect(onGitHub.body).toBe("It wobbles\n\n<sub>Written in Mantra's Tech Workspace by dev1</sub>");
    expect((await stored(id))?.column).toBe("in_progress");
    expect((await getBoard(member, project.id)).in_progress.map((c) => c.title)).toEqual(["Fix header"]);
  });

  it("closes straight away when created in Done", async () => {
    const id = await createIssue(admin, gh, project.id, { repoId: web.id, title: "Already done", column: "done" });
    expect((await stored(id))?.state).toBe("closed");
  });

  it("refuses a repo outside the project (404), a blank title (400) and inactive people (403)", async () => {
    expect(await codeOf(createIssue(member, gh, project.id, { repoId: "6650f0f0f0f0f0f0f0f0f0f0", title: "x" }))).toEqual([404, "NOT_FOUND"]);
    await expect(createIssue(member, gh, project.id, { repoId: web.id, title: "   " })).rejects.toMatchObject({ status: 400, field: "title" });
    expect(await codeOf(createIssue({ ...member, isActive: false }, gh, project.id, { repoId: web.id, title: "x" }))).toEqual([
      403,
      "FORBIDDEN",
    ]);
  });

  it("saves nothing and logs the failure when GitHub refuses", async () => {
    gh.failNext.createIssue = httpError(422, "Validation Failed");
    expect(await codeOf(createIssue(member, gh, project.id, { repoId: web.id, title: "x" }))).toEqual([502, "GITHUB_WRITE_FAILED"]);
    expect(await (await getIssueModel()).countDocuments()).toBe(0);
    const failed = await (await getSyncEventModel()).findOne({ kind: "write", status: "failed" }).lean();
    expect(failed?.error).toContain("HTTP 422");
  });
});

describe("moveIssue", () => {
  it("swaps only the status label and keeps other labels", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Card" });
    await gh.addLabels("acme", "web", 1, ["bug"]);
    await moveIssue(member, gh, project.id, id, "review");
    const labels = gh.issues.get("acme/web")![0].labels.map((l) => (typeof l === "string" ? l : l.name));
    expect(labels).toEqual(["bug", "status: review"]);
    expect((await stored(id))?.column).toBe("review");
  });

  it("closes for Done and reopens with the right label when moved back", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Card", column: "in_progress" });
    await moveIssue(member, gh, project.id, id, "done");
    expect((await stored(id))?.state).toBe("closed");
    await moveIssue(member, gh, project.id, id, "review");
    const after = await stored(id);
    expect(after?.state).toBe("open");
    expect(after?.column).toBe("review");
  });

  it("refuses an unknown column (400) and an issue from another project (404)", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Card" });
    await expect(moveIssue(member, gh, project.id, id, "blocked")).rejects.toMatchObject({ status: 400 });
    const other = await createProject(admin, { name: "Other" });
    expect(await codeOf(moveIssue(member, gh, other.id, id, "review"))).toEqual([404, "NOT_FOUND"]);
  });
});

describe("edit, assign, comment", () => {
  it("edits title and body on GitHub", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Old" });
    await editIssue(member, gh, project.id, id, { title: "New", body: "Details" });
    expect((await stored(id))?.title).toBe("New");
    expect(gh.issues.get("acme/web")![0].body).toBe("Details");
  });

  it("sets assignees, max 10", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Card" });
    await setAssignees(member, gh, project.id, id, ["dev1", "dev1", " boss "]);
    expect((await stored(id))?.assignees.map((a) => a.login)).toEqual(["dev1", "boss"]);
    const tooMany = Array.from({ length: 11 }, (_, i) => `u${i}`);
    await expect(setAssignees(member, gh, project.id, id, tooMany)).rejects.toMatchObject({ status: 400 });
  });

  it("posts a comment with attribution and shows it on the issue", async () => {
    const id = await createIssue(member, gh, project.id, { repoId: web.id, title: "Card" });
    await addComment(admin, gh, project.id, id, "Looks good");
    const detail = await getIssueDetail(member, project.id, id);
    expect(detail.comments.map((c) => c.body)).toEqual(["Looks good\n\n<sub>Written in Mantra's Tech Workspace by The Boss (boss)</sub>"]);
    expect(detail.commentsCount).toBe(1);
    await expect(addComment(admin, gh, project.id, id, "  ")).rejects.toMatchObject({ status: 400 });
  });
});

describe("board and workload", () => {
  beforeEach(async () => {
    const ref = { id: web.id, projectId: project.id };
    const dev1 = [{ id: 2, login: "dev1", avatar_url: null }];
    await applyIssue(ref, ghIssue(1, 1, { title: "Login page", labels: [{ name: "status: in-progress" }], assignees: dev1 }));
    await applyIssue(ref, ghIssue(2, 2, { title: "Footer", labels: [{ name: "status: review" }], assignees: dev1 }));
    await applyIssue(ref, ghIssue(3, 3, { title: "Unowned" }));
    await applyIssue(ref, ghIssue(4, 4, { title: "Shipped", state: "closed", closed_at: new Date().toISOString(), assignees: dev1 }));
    await applyIssue(ref, ghIssue(5, 5, { title: "Ancient", state: "closed", closed_at: "2025-01-01T00:00:00Z" }));
  });

  it("groups by column and keeps Done to the last 14 days", async () => {
    const board = await getBoard(member, project.id);
    expect(board.todo.map((c) => c.title)).toEqual(["Unowned"]);
    expect(board.in_progress.map((c) => c.title)).toEqual(["Login page"]);
    expect(board.review.map((c) => c.title)).toEqual(["Footer"]);
    expect(board.done.map((c) => c.title)).toEqual(["Shipped"]);
  });

  it("filters by assignee, unassigned, text and #number", async () => {
    expect((await getBoard(member, project.id, { assignee: 2 })).todo).toHaveLength(0);
    expect((await getBoard(member, project.id, { assignee: "none" })).todo.map((c) => c.title)).toEqual(["Unowned"]);
    expect((await getBoard(member, project.id, { q: "foot" })).review).toHaveLength(1);
    expect((await getBoard(member, project.id, { q: "#1" })).in_progress).toHaveLength(1);
    expect((await getBoard(member, project.id, { q: "(" })).todo).toHaveLength(0);
  });

  it("lists open issues assigned to the person across projects", async () => {
    const mine = await listMyOpenIssues(member);
    expect(mine.map((i) => i.title).sort()).toEqual(["Footer", "Login page"]);
    expect(mine[0]).toMatchObject({ projectSlug: project.slug, projectName: "Website", repoName: "web" });
    expect(await listMyOpenIssues(admin)).toEqual([]);
  });

  it("orders by the latest GitHub change", async () => {
    const ref = { id: web.id, projectId: project.id };
    const dev1 = [{ id: 2, login: "dev1", avatar_url: null }];
    const newer = { title: "Login page", labels: [{ name: "status: in-progress" }], assignees: dev1, updated_at: "2026-12-05T10:00:00Z" };
    await applyIssue(ref, ghIssue(1, 1, newer));
    expect((await listMyOpenIssues(member))[0].title).toBe("Login page");
  });

  it("leaves out archived projects and unlinked repos", async () => {
    await setProjectArchived(admin, project.id, true);
    expect(await listMyOpenIssues(member)).toEqual([]);
    await setProjectArchived(admin, project.id, false);
    await unlinkRepo(admin, project.id, web.id);
    expect(await listMyOpenIssues(member)).toEqual([]);
  });

  it("refuses inactive people", async () => {
    expect(await codeOf(listMyOpenIssues({ ...member, isActive: false }))).toEqual([403, "FORBIDDEN"]);
  });

  it("shows who is on what", async () => {
    const { people, unassignedOpen } = await getWorkload(member, project.id);
    expect(unassignedOpen).toBe(1);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ counts: { todo: 0, in_progress: 1, review: 1 }, doneLast14Days: 1 });
    expect(people[0].active.map((c) => c.title).sort()).toEqual(["Footer", "Login page"]);
  });
});
