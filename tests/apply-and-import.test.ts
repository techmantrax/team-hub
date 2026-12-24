import { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { applyComment, applyIssue, deleteIssue, removeLabel, renameLabel } from "@/server/issues/apply";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { getRepoModel } from "@/server/projects/project.model";
import { importRepo, markImportFailed, type StepRunner } from "@/server/sync/import";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { FakeGitHub, ghComment, ghIssue, httpError } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

const projectId = new Types.ObjectId();
let repoId: string;
let gh: FakeGitHub;

beforeEach(async () => {
  await (await getIssueModel()).deleteMany({});
  await (await getCommentModel()).deleteMany({});
  await (await getRepoModel()).deleteMany({});
  await (await getSyncEventModel()).deleteMany({});
  const repo = await (await getRepoModel()).create({
    githubId: 100,
    owner: "acme",
    name: "web",
    fullName: "acme/web",
    htmlUrl: "https://github.com/acme/web",
    projectId,
  });
  repoId = repo._id.toString();
  gh = new FakeGitHub();
});

const ref = () => ({ id: repoId, projectId });

describe("applyIssue", () => {
  it("creates, then applies a newer change, and ignores an older one", async () => {
    expect(await applyIssue(ref(), ghIssue(1, 7))).toBe("created");
    expect(
      await applyIssue(ref(), ghIssue(1, 7, { title: "Renamed", labels: [{ name: "status: review" }], updated_at: "2026-12-03T00:00:00Z" })),
    ).toBe("updated");
    expect(await applyIssue(ref(), ghIssue(1, 7, { title: "Old", updated_at: "2026-12-02T00:00:00Z" }))).toBe("stale");

    const issue = await (await getIssueModel()).findOne({ githubId: 1 }).lean();
    expect(issue).toMatchObject({ title: "Renamed", column: "review", number: 7 });
    expect(issue?.projectId?.toString()).toBe(projectId.toString());
  });

  it("is safe to replay the same payload", async () => {
    await applyIssue(ref(), ghIssue(1, 7));
    expect(await applyIssue(ref(), ghIssue(1, 7))).toBe("updated");
    expect(await (await getIssueModel()).countDocuments()).toBe(1);
  });

  it("skips pull requests and maps closed to Done", async () => {
    expect(await applyIssue(ref(), ghIssue(2, 8, { pull_request: { url: "x" } }))).toBe("skipped");
    await applyIssue(ref(), ghIssue(3, 9, { state: "closed", labels: ["status: in-progress"], closed_at: "2026-12-01T11:00:00Z" }));
    expect((await (await getIssueModel()).findOne({ githubId: 3 }).lean())?.column).toBe("done");
  });

  it("stores assignees and author by GitHub ID", async () => {
    await applyIssue(ref(), ghIssue(4, 10, { assignees: [{ id: 2, login: "dev1", avatar_url: null }, null] }));
    const issue = await (await getIssueModel()).findOne({ githubId: 4 }).lean();
    expect(issue?.assignees).toEqual([{ githubId: 2, login: "dev1", avatarUrl: null }]);
    expect(issue?.author).toMatchObject({ githubId: 1, login: "boss" });
  });
});

describe("comments and labels", () => {
  it("applies comments newest-wins and deletes them with their issue", async () => {
    await applyIssue(ref(), ghIssue(1, 7));
    expect(await applyComment(ref(), ghComment(50, 7))).toBe("created");
    expect(await applyComment(ref(), ghComment(50, 7, { body: "old", updated_at: "2026-11-01T00:00:00Z" }))).toBe("stale");
    await deleteIssue(1);
    expect(await (await getCommentModel()).countDocuments()).toBe(0);
  });

  it("follows a label rename and a deleted status label back to To do", async () => {
    await applyIssue(ref(), ghIssue(1, 7, { labels: [{ name: "status: review", color: "1d76db" }, { name: "bug", color: "d73a4a" }] }));
    await renameLabel(repoId, "bug", { name: "defect", color: "000000" });
    let issue = await (await getIssueModel()).findOne({ githubId: 1 }).lean();
    expect(issue?.labels.map((l) => l.name)).toEqual(["status: review", "defect"]);

    await removeLabel(repoId, "status: review");
    issue = await (await getIssueModel()).findOne({ githubId: 1 }).lean();
    expect(issue?.column).toBe("todo");
  });
});

describe("importRepo", () => {
  it("imports every page of issues and comments, skipping PRs, and records the run", async () => {
    gh.pageSize = 2;
    gh.issues.set("acme/web", [
      ghIssue(1, 1, { updated_at: "2026-12-01T01:00:00Z" }),
      ghIssue(2, 2, { updated_at: "2026-12-01T02:00:00Z" }),
      ghIssue(3, 3, { updated_at: "2026-12-01T03:00:00Z", pull_request: {} }),
      ghIssue(4, 4, { updated_at: "2026-12-01T04:00:00Z", state: "closed" }),
    ]);
    gh.comments.set("acme/web", [ghComment(50, 1), ghComment(51, 2)]);

    const steps: string[] = [];
    const recordingStep: StepRunner = (id, work) => {
      steps.push(id);
      return work();
    };
    const result = await importRepo(repoId, gh, { step: recordingStep });

    expect(result.issues).toEqual({ created: 3, updated: 0, stale: 0, skipped: 1 });
    expect(result.comments.created).toBe(2);
    expect(steps).toEqual(["load-repo", "issues-page-1", "issues-page-2", "comments-page-1", "pulls-open-page-1", "pulls-closed-page-1", "finish"]);

    const repo = await (await getRepoModel()).findById(repoId).lean();
    expect(repo?.syncState).toBe("ok");
    expect(repo?.lastSyncedAt).toBeInstanceOf(Date);
    const event = await (await getSyncEventModel()).findOne({ kind: "import" }).lean();
    expect(event?.message).toContain("Full import: 3 new");
  });

  it("skips pull request comments, which GitHub lists with issue comments", async () => {
    gh.issues.set("acme/web", [ghIssue(1, 1), ghIssue(3, 3, { pull_request: {} })]);
    gh.comments.set("acme/web", [ghComment(60, 1), ghComment(61, 3), ghComment(62, 3)]);
    const result = await importRepo(repoId, gh);
    expect(result.comments).toMatchObject({ created: 1, skipped: 2 });
  });

  it("only asks for changes since the given time", async () => {
    gh.issues.set("acme/web", [
      ghIssue(1, 1, { updated_at: "2026-12-01T01:00:00Z" }),
      ghIssue(2, 2, { updated_at: "2026-12-05T01:00:00Z" }),
    ]);
    const result = await importRepo(repoId, gh, { since: "2026-12-04T00:00:00Z" });
    expect(result.issues.created).toBe(1);
  });

  it("throws on a GitHub error so the job retries, and markImportFailed records it", async () => {
    gh.failNext.listIssuesPage = httpError(500, "GitHub broke");
    await expect(importRepo(repoId, gh)).rejects.toThrow("GitHub broke");
    await markImportFailed(repoId, new Error("GitHub broke"));
    expect((await (await getRepoModel()).findById(repoId).lean())?.syncState).toBe("failed");
    expect((await (await getSyncEventModel()).findOne({ status: "failed" }).lean())?.subject).toBe("acme/web");
  });

  it("does nothing for an unknown repo", async () => {
    const result = await importRepo(new Types.ObjectId().toString(), gh);
    expect(result.issues.created).toBe(0);
  });
});
