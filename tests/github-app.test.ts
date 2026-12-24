import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCacheForTests } from "@/server/config/env";
import { findInstallation, isOrgMember, resetGitHubAppForTests } from "@/server/github/app";
import { ciStateOf, combineCi, createOctokitGateway } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const original = { ...process.env };

type Route = { method: string; path: string | RegExp; status: number; body: unknown };
let routes: Route[] = [];
let calls: string[] = [];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  process.env.GITHUB_APP_ID = "12345";
  process.env.GITHUB_APP_PRIVATE_KEY = privateKey;
  resetEnvCacheForTests();
  resetGitHubAppForTests();
  routes = [
    {
      method: "POST",
      path: /\/app\/installations\/\d+\/access_tokens$/,
      status: 201,
      body: { token: "inst-token", expires_at: "2099-01-01T00:00:00Z" },
    },
  ];
  calls = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    calls.push(`${method} ${url.pathname}`);
    const route = routes.find(
      (r) => r.method === method && (typeof r.path === "string" ? r.path === url.pathname : r.path.test(url.pathname)),
    );
    return route ? json(route.status, route.body) : json(404, { message: "Not Found" });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...original };
  resetEnvCacheForTests();
  resetGitHubAppForTests();
});

describe("GitHub App installation", () => {
  it("finds an organization installation", async () => {
    routes.push({ method: "GET", path: "/orgs/acme/installation", status: 200, body: { id: 11 } });
    expect(await findInstallation("acme")).toEqual({ id: 11, kind: "org" });
  });

  it("falls back to a personal account when the org lookup is 404", async () => {
    routes.push({ method: "GET", path: "/users/jkarthikeya56/installation", status: 200, body: { id: 22 } });
    expect(await findInstallation("jkarthikeya56")).toEqual({ id: 22, kind: "user" });
    // Cached: no second lookup.
    await findInstallation("JKarthikeya56");
    expect(calls.filter((c) => c.includes("/installation")).length).toBe(2);
  });

  it("says clearly when the app isn't installed on the account", async () => {
    await expect(findInstallation("nobody")).rejects.toSatisfy(
      (e) => e instanceof AppError && e.code === "GITHUB_APP_NOT_INSTALLED",
    );
  });

  it("on a personal account, only the owner counts as a member, without asking GitHub for an org list", async () => {
    routes.push({ method: "GET", path: "/users/jkarthikeya56/installation", status: 200, body: { id: 22 } });
    expect(await isOrgMember("jkarthikeya56", "JKarthikeya56")).toBe(true);
    expect(await isOrgMember("jkarthikeya56", "someone-else")).toBe(false);
    expect(calls.some((c) => c.includes("/members/"))).toBe(false);
  });

  it("lists the owner as the only member and no teams on a personal account", async () => {
    routes.push(
      { method: "GET", path: "/users/jkarthikeya56/installation", status: 200, body: { id: 22 } },
      {
        method: "GET",
        path: "/users/jkarthikeya56",
        status: 200,
        body: { id: 777, login: "jkarthikeya56", avatar_url: "https://avatars.githubusercontent.com/u/777" },
      },
    );
    const gh = createOctokitGateway("jkarthikeya56");
    expect(await gh.listOrgMembers()).toEqual([
      { id: 777, login: "jkarthikeya56", avatarUrl: "https://avatars.githubusercontent.com/u/777" },
    ]);
    expect(await gh.listOrgTeams()).toEqual([]);
  });
});

describe("pull requests over GraphQL", () => {
  const node = (overrides: Record<string, unknown> = {}) => ({
    databaseId: 501,
    id: "PR_kw",
    number: 7,
    title: "Fix login",
    url: "https://github.com/acme/web/pull/7",
    state: "OPEN",
    isDraft: false,
    mergedAt: null,
    closedAt: null,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-02T10:00:00Z",
    headRefName: "fix/login",
    baseRefName: "main",
    headRefOid: "abc123",
    reviewDecision: "CHANGES_REQUESTED",
    author: { login: "dev1", avatarUrl: null, databaseId: 2 },
    closingIssuesReferences: {
      nodes: [
        { number: 12, repository: { nameWithOwner: "acme/web" } },
        { number: 3, repository: { nameWithOwner: "acme/api" } },
      ],
    },
    ...overrides,
  });

  beforeEach(() => {
    routes.push({ method: "GET", path: "/orgs/acme/installation", status: 200, body: { id: 11 } });
  });

  it("maps a page of PRs, their linked issues and CI", async () => {
    routes.push({
      method: "POST",
      path: "/graphql",
      status: 200,
      body: {
        data: {
          repository: {
            pullRequests: {
              pageInfo: { hasNextPage: true, endCursor: "c2" },
              nodes: [node(), node({ databaseId: 502, number: 8, state: "MERGED", isDraft: false })],
            },
          },
        },
      },
    });
    // CI for the open PR comes from the REST checks and statuses APIs (no Contents permission needed).
    routes.push(
      {
        method: "GET",
        path: "/repos/acme/web/commits/abc123/check-runs",
        status: 200,
        body: {
          total_count: 2,
          check_runs: [
            { status: "completed", conclusion: "success" },
            { status: "completed", conclusion: "failure" },
          ],
        },
      },
      { method: "GET", path: "/repos/acme/web/commits/abc123/status", status: 200, body: { state: "pending", total_count: 0 } },
    );
    const page = await createOctokitGateway("acme").listPullsPage("acme", "web", { states: ["open", "merged"], cursor: null });
    expect(page.nextCursor).toBe("c2");
    expect(page.items[0]).toMatchObject({
      id: 501,
      number: 7,
      state: "open",
      headSha: "abc123",
      reviewDecision: "changes_requested",
      ci: "failure",
      linkedIssues: [
        { repo: "acme/web", number: 12 },
        { repo: "acme/api", number: 3 },
      ],
      author: { id: 2, login: "dev1", avatarUrl: null },
    });
    expect(page.items[1]).toMatchObject({ state: "merged", ci: "none" });
    // Never asks GitHub for commit contents, and doesn't spend calls on CI for merged PRs.
    expect(calls.filter((c) => c.includes("/check-runs"))).toEqual(["GET /repos/acme/web/commits/abc123/check-runs"]);
  });

  it("returns null for a PR that doesn't exist", async () => {
    routes.push({ method: "POST", path: "/graphql", status: 200, body: { data: { repository: { pullRequest: null } } } });
    expect(await createOctokitGateway("acme").getPull("acme", "web", 999)).toBeNull();
  });

  it("combines check runs and commit statuses: failing beats running beats passing", () => {
    const done = (conclusion: string) => ({ status: "completed", conclusion });
    expect(combineCi([], null)).toBe("none");
    expect(combineCi([], { state: "pending", total_count: 0 })).toBe("none");
    expect(combineCi([done("success"), done("skipped")], null)).toBe("success");
    expect(combineCi([done("success"), { status: "in_progress", conclusion: null }], null)).toBe("pending");
    expect(combineCi([done("success"), { status: "in_progress", conclusion: null }, done("timed_out")], null)).toBe("failure");
    expect(combineCi([done("cancelled")], null)).toBe("failure");
    expect(combineCi([], { state: "success", total_count: 2 })).toBe("success");
    expect(combineCi([done("success")], { state: "error", total_count: 1 })).toBe("failure");
    expect(combineCi([done("success")], { state: "pending", total_count: 1 })).toBe("pending");
  });

  it("maps every CI rollup state", () => {
    expect(["SUCCESS", "FAILURE", "ERROR", "PENDING", "EXPECTED", null, undefined, "WEIRD"].map(ciStateOf)).toEqual([
      "success",
      "failure",
      "failure",
      "pending",
      "pending",
      "none",
      "none",
      "none",
    ]);
  });
});
