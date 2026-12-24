import { sign } from "@octokit/webhooks-methods";
import { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/github/webhook/route";
import { resetEnvCacheForTests } from "@/server/config/env";
import { getIssueModel } from "@/server/issues/issue.model";
import { getRepoModel } from "@/server/projects/project.model";
import { getDeliveryModel } from "@/server/sync/webhooks";
import { ghIssue } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

const SECRET = "route-secret";
const repository = { id: 100, name: "web", full_name: "acme/web", html_url: "https://github.com/acme/web", owner: { login: "acme" } };

beforeEach(async () => {
  process.env.GITHUB_WEBHOOK_SECRET = SECRET;
  delete process.env.INNGEST_EVENT_KEY;
  delete process.env.INNGEST_DEV;
  resetEnvCacheForTests();
  await (await getRepoModel()).deleteMany({});
  await (await getIssueModel()).deleteMany({});
  await (await getDeliveryModel()).deleteMany({});
  await (await getRepoModel()).create({
    githubId: 100,
    owner: "acme",
    name: "web",
    fullName: "acme/web",
    htmlUrl: repository.html_url,
    projectId: new Types.ObjectId(),
  });
});

afterEach(() => {
  delete process.env.GITHUB_WEBHOOK_SECRET;
  resetEnvCacheForTests();
});

async function post(body: string, headers: Record<string, string>) {
  return POST(new Request("http://localhost/api/github/webhook", { method: "POST", body, headers }));
}

describe("POST /api/github/webhook", () => {
  it("accepts a signed delivery and (with no Inngest configured) processes it inline", async () => {
    const body = JSON.stringify({ action: "opened", repository, issue: ghIssue(1, 7) });
    const response = await post(body, {
      "x-github-delivery": "abc",
      "x-github-event": "issues",
      "x-hub-signature-256": await sign(SECRET, body),
    });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "accepted", delivery_id: "abc" });
    expect(await (await getIssueModel()).countDocuments()).toBe(1);
  });

  it("answers 401 in the standard error shape for a bad signature", async () => {
    const response = await post("{}", { "x-github-delivery": "abc", "x-github-event": "issues", "x-hub-signature-256": "sha256=nope" });
    expect(response.status).toBe(401);
    expect((await response.json()).error).toMatchObject({ code: "BAD_SIGNATURE" });
  });

  it("answers 503 when no webhook secret is configured", async () => {
    delete process.env.GITHUB_WEBHOOK_SECRET;
    resetEnvCacheForTests();
    const response = await post("{}", {});
    expect(response.status).toBe(503);
  });
});
