import { sign } from "@octokit/webhooks-methods";
import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/http/errors";
import { applyIssue } from "@/server/issues/apply";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { getBoard } from "@/server/issues/issues.service";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { createProject, linkRepo, unlinkRepo, type Project, type Repo } from "@/server/projects/projects.service";
import { applyPull } from "@/server/pulls/apply";
import { getPullModel } from "@/server/pulls/pull.model";
import { countProjectPulls, listProjectPulls, listPullsForIssue, worstCi } from "@/server/pulls/pulls.service";
import { importRepo } from "@/server/sync/import";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { getDeliveryModel, processDelivery, receiveWebhook } from "@/server/sync/webhooks";
import { FakeGitHub, ghIssue, ghPull, httpError, repo } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

const SECRET = "webhook-test-secret";
let admin: Person;
let member: Person;
let gh: FakeGitHub;
let project: Project;
let web: Repo;
let seq = 0;

beforeEach(async () => {
  for (const get of [
    getPersonModel,
    getProjectModel,
    getRepoModel,
    getIssueModel,
    getCommentModel,
    getPullModel,
    getSyncEventModel,
    getDeliveryModel,
  ]) {
    await (await (get as () => Promise<{ deleteMany: (f: object) => Promise<unknown> }>)()).deleteMany({});
  }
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
  gh = new FakeGitHub();
  gh.repos = [repo(100, "web"), repo(101, "api")];
  project = await createProject(admin, { name: "Website" });
  web = await linkRepo(admin, project.id, 100, gh);
});

const ref = () => ({ id: web.id, projectId: project.id, fullName: "acme/web" });

async function deliver(event: string, payload: object) {
  const deliveryId = `pr-${++seq}`;
  const rawBody = JSON.stringify(payload);
  await receiveWebhook({ deliveryId, event, signature: await sign(SECRET, rawBody), rawBody, secret: SECRET });
  return processDelivery(deliveryId, undefined, () => gh);
}

const repository = {
  id: 100,
  name: "web",
  full_name: "acme/web",
  html_url: "https://github.com/acme/web",
  owner: { login: "acme" },
};

describe("applyPull", () => {
  it("stores a PR and keeps only issue links to its own repo", async () => {
    const result = await applyPull(
      ref(),
      ghPull(500, 7, {
        linkedIssues: [
          { repo: "acme/web", number: 12 },
          { repo: "ACME/web", number: 12 },
          { repo: "acme/api", number: 3 },
        ],
        ci: "success",
      }),
    );
    expect(result).toBe("created");
    const stored = await (await getPullModel()).findOne({ githubId: 500 }).lean();
    expect(stored).toMatchObject({ number: 7, state: "open", linkedIssueNumbers: [12], ci: "success", ciSha: "sha7" });
  });

  it("ignores an older version of the PR but still takes a newer CI result", async () => {
    await applyPull(
      ref(),
      ghPull(500, 7, { title: "New title", updatedAt: "2026-12-05T00:00:00Z", ci: "pending" }),
      new Date("2026-12-05T00:00:00Z"),
    );
    const result = await applyPull(
      ref(),
      ghPull(500, 7, { title: "Old title", updatedAt: "2026-12-01T00:00:00Z", ci: "success" }),
      new Date("2026-12-06T00:00:00Z"),
    );
    expect(result).toBe("stale");
    expect(await (await getPullModel()).findOne({ githubId: 500 }).lean()).toMatchObject({ title: "New title", ci: "success" });
  });

  it("drops a CI result read earlier than the one held, and one for an old commit", async () => {
    await applyPull(ref(), ghPull(500, 7, { ci: "failure" }), new Date("2026-12-06T00:00:00Z"));
    await applyPull(ref(), ghPull(500, 7, { ci: "success" }), new Date("2026-12-05T00:00:00Z"));
    expect((await (await getPullModel()).findOne({ githubId: 500 }).lean())?.ci).toBe("failure");

    // New commit pushed: the PR moves to sha-new, so a late result for sha7 must not stick.
    await applyPull(
      ref(),
      ghPull(500, 7, { headSha: "sha-new", updatedAt: "2026-12-07T00:00:00Z", ci: "pending" }),
      new Date("2026-12-07T00:00:00Z"),
    );
    await applyPull(
      ref(),
      ghPull(500, 7, { headSha: "sha7", updatedAt: "2026-12-01T00:00:00Z", ci: "success" }),
      new Date("2026-12-08T00:00:00Z"),
    );
    expect(await (await getPullModel()).findOne({ githubId: 500 }).lean()).toMatchObject({ headSha: "sha-new", ci: "pending" });
  });
});

describe("importing pull requests", () => {
  it("reads every open PR and the closed/merged ones changed since the last sync", async () => {
    gh.pullPageSize = 2;
    gh.setPull("acme", "web", ghPull(1, 1, { updatedAt: "2026-11-01T00:00:00Z" }));
    gh.setPull("acme", "web", ghPull(2, 2, { updatedAt: "2026-12-06T00:00:00Z" }));
    gh.setPull("acme", "web", ghPull(3, 3, { updatedAt: "2026-12-07T00:00:00Z" }));
    gh.setPull(
      "acme",
      "web",
      ghPull(4, 4, { state: "merged", updatedAt: "2026-12-06T00:00:00Z", mergedAt: "2026-12-06T00:00:00Z" }),
    );
    gh.setPull("acme", "web", ghPull(5, 5, { state: "closed", updatedAt: "2026-11-02T00:00:00Z" }));

    const result = await importRepo(web.id, gh, { since: "2026-12-05T00:00:00Z" });
    // All three open PRs (even #1, unchanged since November) and only the merged one after the cut-off.
    expect(result.pulls.created).toBe(4);
    const numbers = (await (await getPullModel()).find().lean()).map((p) => p.number).sort();
    expect(numbers).toEqual([1, 2, 3, 4]);
  });

  it("imports everything on a full import", async () => {
    gh.setPull("acme", "web", ghPull(5, 5, { state: "closed", updatedAt: "2026-11-02T00:00:00Z" }));
    const result = await importRepo(web.id, gh);
    expect(result.pulls.created).toBe(1);
  });

  it("fails the import (so it retries) when GitHub's PR API fails", async () => {
    gh.failNext.listPullsPage = httpError(502, "Bad gateway");
    await expect(importRepo(web.id, gh)).rejects.toThrow("Bad gateway");
  });
});

describe("pull request webhooks", () => {
  it("re-reads the PR on pull_request events, so linked issues and CI come along", async () => {
    gh.setPull("acme", "web", ghPull(600, 9, { linkedIssues: [{ repo: "acme/web", number: 12 }], ci: "pending" }));
    expect(await deliver("pull_request", { action: "opened", repository, pull_request: { number: 9 } })).toBe("ok");
    expect(await (await getPullModel()).findOne({ githubId: 600 }).lean()).toMatchObject({
      linkedIssueNumbers: [12],
      ci: "pending",
    });
  });

  it("refreshes CI for every PR whose head is the checked commit", async () => {
    gh.setPull("acme", "web", ghPull(600, 9, { headSha: "abc", ci: "pending" }));
    await deliver("pull_request", { action: "opened", repository, pull_request: { number: 9 } });
    gh.setPull("acme", "web", ghPull(600, 9, { headSha: "abc", ci: "failure" }));
    expect(
      await deliver("check_suite", { action: "completed", repository, check_suite: { head_sha: "abc", pull_requests: [] } }),
    ).toBe("ok");
    expect((await (await getPullModel()).findOne({ githubId: 600 }).lean())?.ci).toBe("failure");

    gh.setPull("acme", "web", ghPull(600, 9, { headSha: "abc", ci: "success" }));
    expect(await deliver("status", { repository, sha: "abc", state: "success" })).toBe("ok");
    expect((await (await getPullModel()).findOne({ githubId: 600 }).lean())?.ci).toBe("success");
  });

  it("picks up a PR named in a check_run even if it wasn't stored yet", async () => {
    gh.setPull("acme", "web", ghPull(601, 10, { headSha: "def", ci: "success" }));
    expect(
      await deliver("check_run", {
        action: "completed",
        repository,
        check_run: { head_sha: "def", pull_requests: [{ number: 10 }] },
      }),
    ).toBe("ok");
    expect(await (await getPullModel()).countDocuments({ githubId: 601 })).toBe(1);
  });

  it("ignores checks for commits no PR points at, and repos that aren't linked", async () => {
    expect(
      await deliver("check_suite", { action: "completed", repository, check_suite: { head_sha: "nothing", pull_requests: [] } }),
    ).toBe("ignored");
    expect(
      await deliver("pull_request", { action: "opened", repository: { ...repository, id: 999 }, pull_request: { number: 1 } }),
    ).toBe("ignored");
  });

  it("records a failed delivery when GitHub can't be read, so it is retried", async () => {
    gh.failNext.getPull = httpError(500, "GitHub down");
    const rawBody = JSON.stringify({ action: "opened", repository, pull_request: { number: 9 } });
    await receiveWebhook({
      deliveryId: "pr-fail",
      event: "pull_request",
      signature: await sign(SECRET, rawBody),
      rawBody,
      secret: SECRET,
    });
    await expect(processDelivery("pr-fail", undefined, () => gh)).rejects.toThrow("GitHub down");
    expect((await (await getDeliveryModel()).findOne({ deliveryId: "pr-fail" }).lean())?.status).toBe("failed");
  });

  it("is retried, not dropped, when GitHub isn't configured", async () => {
    const rawBody = JSON.stringify({ action: "opened", repository, pull_request: { number: 9 } });
    await receiveWebhook({
      deliveryId: "pr-nogh",
      event: "pull_request",
      signature: await sign(SECRET, rawBody),
      rawBody,
      secret: SECRET,
    });
    await expect(processDelivery("pr-nogh", undefined, () => null)).rejects.toBeInstanceOf(AppError);
  });
});

describe("reading pull requests", () => {
  beforeEach(async () => {
    await applyIssue({ id: web.id, projectId: project.id }, ghIssue(1, 12, { title: "Login broken" }));
    await applyIssue({ id: web.id, projectId: project.id }, ghIssue(2, 13, { title: "No PRs here" }));
    await applyPull(
      ref(),
      ghPull(700, 20, { linkedIssues: [{ repo: "acme/web", number: 12 }], ci: "success", updatedAt: "2026-12-03T00:00:00Z" }),
    );
    await applyPull(
      ref(),
      ghPull(701, 21, { linkedIssues: [{ repo: "acme/web", number: 12 }], ci: "failure", updatedAt: "2026-12-04T00:00:00Z" }),
    );
    await applyPull(
      ref(),
      ghPull(702, 22, {
        state: "merged",
        linkedIssues: [{ repo: "acme/web", number: 12 }],
        ci: "failure",
        updatedAt: "2026-12-02T00:00:00Z",
      }),
    );
    await applyPull(ref(), ghPull(703, 23, { state: "closed", updatedAt: "2026-12-01T00:00:00Z" }));
  });

  it("lists a project's PRs by state, newest change first, with counts", async () => {
    expect((await listProjectPulls(member, project.id)).map((p) => p.number)).toEqual([21, 20]);
    expect((await listProjectPulls(member, project.id, "merged")).map((p) => p.number)).toEqual([22]);
    expect((await listProjectPulls(member, project.id, "all")).map((p) => p.number)).toEqual([21, 20, 22, 23]);
    expect(await countProjectPulls(member, project.id)).toEqual({ open: 2, merged: 1, closed: 1, all: 4 });
  });

  it("lists the PRs that close an issue", async () => {
    const issue = await (await getIssueModel()).findOne({ number: 12 }).lean();
    expect((await listPullsForIssue(member, project.id, issue!._id.toString())).map((p) => p.number)).toEqual([21, 20, 22]);
    await expect(listPullsForIssue(member, project.id, "6650f0f0f0f0f0f0f0f0f0f0")).rejects.toMatchObject({ status: 404 });
  });

  it("puts a PR summary on board cards: counts and the worst CI of the open PRs", async () => {
    const board = await getBoard(member, project.id);
    const card12 = board.todo.find((c) => c.number === 12);
    expect(card12?.pulls).toEqual({ total: 3, open: 2, merged: 1, ci: "failure" });
    expect(board.todo.find((c) => c.number === 13)?.pulls).toBeUndefined();
  });

  it("refuses inactive people", async () => {
    await expect(listProjectPulls({ ...member, isActive: false }, project.id)).rejects.toMatchObject({ status: 403 });
  });

  it("moves PRs out of the project when the repo is unlinked", async () => {
    await unlinkRepo(admin, project.id, web.id);
    expect(await listProjectPulls(member, project.id, "all")).toEqual([]);
    await linkRepo(admin, project.id, 100, gh);
    expect((await listProjectPulls(member, project.id, "all")).length).toBe(4);
  });

  it("orders CI states by urgency", () => {
    expect(worstCi(["success", "pending"])).toBe("pending");
    expect(worstCi(["success", "failure", "pending"])).toBe("failure");
    expect(worstCi([])).toBe("none");
  });
});
