import { sign } from "@octokit/webhooks-methods";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { getRepoModel } from "@/server/projects/project.model";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { getDeliveryModel, processDelivery, receiveWebhook } from "@/server/sync/webhooks";
import { ghComment, ghIssue } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

const SECRET = "webhook-test-secret";
const projectId = new Types.ObjectId();
const repository = { id: 100, name: "web", full_name: "acme/web", html_url: "https://github.com/acme/web", owner: { login: "acme" } };
let seq = 0;

beforeEach(async () => {
  for (const get of [getIssueModel, getCommentModel, getRepoModel, getSyncEventModel, getDeliveryModel] as const) {
    await (await (get as () => Promise<{ deleteMany: (f: object) => Promise<unknown> }>)()).deleteMany({});
  }
  await (await getRepoModel()).create({ githubId: 100, owner: "acme", name: "web", fullName: "acme/web", htmlUrl: repository.html_url, projectId });
  await (await getRepoModel()).create({ githubId: 200, owner: "acme", name: "lab", fullName: "acme/lab", htmlUrl: "https://github.com/acme/lab", projectId: null });
});

async function deliver(event: string, payload: object, deliveryId = `d-${++seq}`) {
  const rawBody = JSON.stringify(payload);
  const result = await receiveWebhook({ deliveryId, event, signature: await sign(SECRET, rawBody), rawBody, secret: SECRET });
  if (result.outcome !== "accepted") return { result, processed: null };
  return { result, processed: await processDelivery(deliveryId) };
}

describe("receiveWebhook", () => {
  it("rejects a bad signature (401) and missing headers (400)", async () => {
    const rawBody = JSON.stringify({ action: "opened" });
    expect(await receiveWebhook({ deliveryId: "x", event: "issues", signature: "sha256=bad", rawBody, secret: SECRET })).toMatchObject({
      outcome: "rejected",
      status: 401,
    });
    expect(
      await receiveWebhook({ deliveryId: null, event: "issues", signature: await sign(SECRET, rawBody), rawBody, secret: SECRET }),
    ).toMatchObject({ outcome: "rejected", status: 400 });
  });

  it("stores a delivery once; a redelivery is processed again only if it never finished", async () => {
    const payload = { action: "opened", repository, issue: ghIssue(1, 7) };
    const rawBody = JSON.stringify(payload);
    const signature = await sign(SECRET, rawBody);
    const first = await receiveWebhook({ deliveryId: "same", event: "issues", signature, rawBody, secret: SECRET });
    expect(first.outcome).toBe("accepted");
    expect(await receiveWebhook({ deliveryId: "same", event: "issues", signature, rawBody, secret: SECRET })).toEqual({
      outcome: "duplicate",
      deliveryId: "same",
      needsProcessing: true,
    });
    await processDelivery("same");
    expect(await receiveWebhook({ deliveryId: "same", event: "issues", signature, rawBody, secret: SECRET })).toMatchObject({
      needsProcessing: false,
    });
    expect(await processDelivery("same")).toBe("already_done");
  });
});

describe("processDelivery", () => {
  it("opens, moves and closes an issue", async () => {
    await deliver("issues", { action: "opened", repository, issue: ghIssue(1, 7) });
    await deliver("issues", {
      action: "labeled",
      repository,
      issue: ghIssue(1, 7, { labels: [{ name: "status: in-progress" }], updated_at: "2026-12-02T00:00:00Z" }),
    });
    let issue = await (await getIssueModel()).findOne({ githubId: 1 }).lean();
    expect(issue?.column).toBe("in_progress");

    await deliver("issues", { action: "closed", repository, issue: ghIssue(1, 7, { state: "closed", updated_at: "2026-12-03T00:00:00Z" }) });
    issue = await (await getIssueModel()).findOne({ githubId: 1 }).lean();
    expect(issue?.column).toBe("done");
    expect((await (await getRepoModel()).findOne({ githubId: 100 }).lean())?.lastWebhookAt).toBeInstanceOf(Date);
  });

  it("ignores repos that aren't linked to a project", async () => {
    const { processed } = await deliver("issues", { action: "opened", repository: { ...repository, id: 200 }, issue: ghIssue(9, 1) });
    expect(processed).toBe("ignored");
    expect(await (await getIssueModel()).countDocuments()).toBe(0);
  });

  it("deletes an issue, and handles a transfer out of the repo", async () => {
    await deliver("issues", { action: "opened", repository, issue: ghIssue(1, 7) });
    await deliver("issues", { action: "opened", repository, issue: ghIssue(2, 8) });
    await deliver("issues", { action: "deleted", repository, issue: ghIssue(1, 7) });
    await deliver("issues", { action: "transferred", repository, issue: ghIssue(2, 8), changes: { new_repository: { id: 999 } } });
    expect(await (await getIssueModel()).countDocuments()).toBe(0);
  });

  it("adds, edits and deletes comments, and skips comments on pull requests", async () => {
    const issue = ghIssue(1, 7, { comments: 1 });
    await deliver("issue_comment", { action: "created", repository, issue, comment: ghComment(50, 7) });
    await deliver("issue_comment", {
      action: "edited",
      repository,
      issue,
      comment: ghComment(50, 7, { body: "edited", updated_at: "2026-12-04T00:00:00Z" }),
    });
    expect((await (await getCommentModel()).findOne({ githubId: 50 }).lean())?.body).toBe("edited");
    expect((await (await getIssueModel()).findOne({ githubId: 1 }).lean())?.commentsCount).toBe(1);

    await deliver("issue_comment", { action: "deleted", repository, issue, comment: ghComment(50, 7) });
    expect(await (await getCommentModel()).countDocuments()).toBe(0);

    const { processed } = await deliver("issue_comment", {
      action: "created",
      repository,
      issue: ghIssue(3, 9, { pull_request: {} }),
      comment: ghComment(60, 9),
    });
    expect(processed).toBe("ignored");
  });

  it("follows label renames and repo renames", async () => {
    await deliver("issues", { action: "opened", repository, issue: ghIssue(1, 7, { labels: [{ name: "bug", color: "red" }] }) });
    await deliver("label", { action: "edited", repository, label: { name: "defect", color: "000" }, changes: { name: { from: "bug" } } });
    expect((await (await getIssueModel()).findOne({ githubId: 1 }).lean())?.labels[0].name).toBe("defect");

    await deliver("repository", { action: "renamed", repository: { ...repository, name: "website", full_name: "acme/website" } });
    expect((await (await getRepoModel()).findOne({ githubId: 100 }).lean())?.fullName).toBe("acme/website");
  });

  it("logs when the app loses access to a linked repo", async () => {
    await deliver("installation_repositories", { action: "removed", repositories_removed: [{ id: 100, full_name: "acme/web" }] });
    const event = await (await getSyncEventModel()).findOne({ status: "failed" }).lean();
    expect(event?.message).toContain("lost access");
  });

  it("marks a failing delivery as failed, logs it, and throws so the job retries", async () => {
    const Deliveries = await getDeliveryModel();
    await Deliveries.create({ deliveryId: "broken", event: "issues", payload: { action: "opened", repository, issue: { id: 1 } } });
    await expect(processDelivery("broken")).rejects.toThrow();
    const stored = await Deliveries.findOne({ deliveryId: "broken" }).lean();
    expect(stored).toMatchObject({ status: "failed", attempts: 1 });
    expect(await (await getSyncEventModel()).countDocuments({ kind: "webhook", status: "failed" })).toBe(1);
  });
});
