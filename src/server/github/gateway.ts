import { composePaginateRest } from "@octokit/plugin-paginate-rest";
import { getEnv } from "@/server/config/env";
import { findInstallation, installationOctokitForOrg } from "@/server/github/app";

export type GhUser = { id: number; login: string; avatarUrl: string | null };
export type GhTeam = { id: number; slug: string; name: string; memberIds: number[] };
export type GhRepo = {
  id: number;
  owner: string;
  name: string;
  fullName: string;
  isPrivate: boolean;
  htmlUrl: string;
  defaultBranch: string;
};
export type LabelSpec = { name: string; color: string; description: string };

/** The parts of GitHub's issue JSON we use. Same shape in REST responses and webhook payloads. */
export type GhIssue = {
  id: number;
  node_id: string;
  number: number;
  title: string;
  body?: string | null;
  state: "open" | "closed" | string;
  state_reason?: string | null;
  labels: Array<string | { name?: string; color?: string | null }>;
  assignees?: Array<{ id: number; login: string; avatar_url?: string | null } | null> | null;
  user?: { id: number; login: string; avatar_url?: string | null } | null;
  html_url: string;
  comments?: number;
  milestone?: { number: number; title: string } | null;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
  pull_request?: unknown;
};

export type GhComment = {
  id: number;
  issue_url: string;
  html_url: string;
  body?: string | null;
  user?: { id: number; login: string; avatar_url?: string | null } | null;
  created_at: string;
  updated_at: string;
};

export type Page<T> = { items: T[]; hasNext: boolean };

/** Combined result of a PR head commit's checks and statuses. */
export type CiState = "success" | "failure" | "pending" | "none";
export type PullState = "open" | "closed" | "merged";
export type ReviewDecision = "approved" | "changes_requested" | "review_required" | null;

/** A pull request as we read it from GitHub's GraphQL API (one query gives PR, linked issues and CI). */
export type GhPull = {
  id: number;
  nodeId: string;
  number: number;
  title: string;
  url: string;
  state: PullState;
  draft: boolean;
  author: { id: number | null; login: string; avatarUrl: string | null } | null;
  headRef: string;
  baseRef: string;
  headSha: string;
  reviewDecision: ReviewDecision;
  /** Issues this PR closes when merged ("Fixes #12" or linked in GitHub's sidebar), with their repo. */
  linkedIssues: Array<{ repo: string; number: number }>;
  ci: CiState;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  mergedAt: string | null;
};

export type PullPage = { items: GhPull[]; nextCursor: string | null };

/**
 * Everything the app asks GitHub, behind one interface so services can be
 * tested with a fake and pages can show "not connected" when the app isn't set up.
 */
export interface GitHubGateway {
  org: string;
  listOrgMembers(): Promise<GhUser[]>;
  getUserName(login: string): Promise<string | null>;
  /** A GitHub user by username, or null if no such account. */
  getUser(login: string): Promise<GhUser | null>;
  listOrgTeams(): Promise<GhTeam[]>;
  listInstallationRepos(): Promise<GhRepo[]>;
  ensureLabel(owner: string, repo: string, label: LabelSpec): Promise<"created" | "exists">;
  /** Issues (and PRs, which callers skip) updated since `since`, oldest update first. */
  listIssuesPage(owner: string, repo: string, page: number, since?: Date): Promise<Page<GhIssue>>;
  listCommentsPage(owner: string, repo: string, page: number, since?: Date): Promise<Page<GhComment>>;

  // Writes. Each returns GitHub's resulting object so it can be applied to our copy.
  createIssue(owner: string, repo: string, input: { title: string; body: string; labels: string[]; assignees: string[] }): Promise<GhIssue>;
  updateIssue(
    owner: string,
    repo: string,
    number: number,
    input: { title?: string; body?: string; state?: "open" | "closed"; state_reason?: "completed" | "reopened"; assignees?: string[] },
  ): Promise<GhIssue>;
  addLabels(owner: string, repo: string, number: number, labels: string[]): Promise<void>;
  removeLabel(owner: string, repo: string, number: number, label: string): Promise<void>;
  getIssue(owner: string, repo: string, number: number): Promise<GhIssue>;
  createComment(owner: string, repo: string, number: number, body: string): Promise<GhComment>;

  // Pull requests (read only). Newest update first; `states` picks open, closed and/or merged.
  listPullsPage(owner: string, repo: string, options: { states: PullState[]; cursor: string | null }): Promise<PullPage>;
  getPull(owner: string, repo: string, number: number): Promise<GhPull | null>;
}

export type GitHubConnection = { connected: true; gateway: GitHubGateway } | { connected: false; missing: string[] };

export function getGitHubConnection(): GitHubConnection {
  const env = getEnv();
  const missing = [
    !env.GITHUB_APP_ID && "GITHUB_APP_ID",
    !env.GITHUB_APP_PRIVATE_KEY && "GITHUB_APP_PRIVATE_KEY",
    !env.GITHUB_ORG && "GITHUB_ORG",
  ].filter((name): name is string => Boolean(name));
  if (missing.length > 0) return { connected: false, missing };
  return { connected: true, gateway: createOctokitGateway(env.GITHUB_ORG as string) };
}

function statusOf(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : undefined;
}

const PULL_FIELDS = `
  fragment PullFields on PullRequest {
    databaseId id number title url state isDraft mergedAt closedAt createdAt updatedAt
    headRefName baseRefName headRefOid reviewDecision
    author { login avatarUrl ... on User { databaseId } }
    closingIssuesReferences(first: 20) { nodes { number repository { nameWithOwner } } }
  }`;

const PULLS_QUERY = `
  query Pulls($owner: String!, $name: String!, $states: [PullRequestState!], $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(first: 50, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes { ...PullFields }
      }
    }
  }
  ${PULL_FIELDS}`;

const PULL_QUERY = `
  query Pull($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) { pullRequest(number: $number) { ...PullFields } }
  }
  ${PULL_FIELDS}`;

type GqlPull = {
  databaseId: number;
  id: string;
  number: number;
  title: string;
  url: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  mergedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  headRefName: string;
  baseRefName: string;
  headRefOid: string;
  reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;
  author: { login: string; avatarUrl: string | null; databaseId?: number } | null;
  closingIssuesReferences: { nodes: Array<{ number: number; repository: { nameWithOwner: string } }> };
};

/** GitHub's rollup states: SUCCESS, FAILURE, ERROR, PENDING, EXPECTED, or none at all. */
export function ciStateOf(rollup: string | null | undefined): CiState {
  switch (rollup) {
    case "SUCCESS":
      return "success";
    case "FAILURE":
    case "ERROR":
      return "failure";
    case "PENDING":
    case "EXPECTED":
      return "pending";
    default:
      return "none";
  }
}

export type CheckRunLite = { status: string; conclusion: string | null };
export type CombinedStatusLite = { state: string; total_count: number };

const FAILED_CONCLUSIONS = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);
const PASSED_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

/**
 * One CI state for a commit, from its check runs (GitHub Actions and most CI apps)
 * and its commit statuses (older CI tools). Failing beats running beats passing.
 * Uses only the Checks and Commit statuses permissions; no access to code is needed.
 */
export function combineCi(checkRuns: CheckRunLite[], combined: CombinedStatusLite | null): CiState {
  const statuses = combined && combined.total_count > 0 ? combined.state : null;
  if (checkRuns.some((r) => r.status === "completed" && r.conclusion && FAILED_CONCLUSIONS.has(r.conclusion)) || statuses === "failure" || statuses === "error") {
    return "failure";
  }
  if (checkRuns.some((r) => r.status !== "completed") || statuses === "pending") return "pending";
  if (checkRuns.some((r) => r.conclusion && PASSED_CONCLUSIONS.has(r.conclusion)) || statuses === "success") return "success";
  return "none";
}

export function toGhPull(node: GqlPull): GhPull {
  return {
    id: node.databaseId,
    nodeId: node.id,
    number: node.number,
    title: node.title,
    url: node.url,
    state: node.state === "MERGED" ? "merged" : node.state === "CLOSED" ? "closed" : "open",
    draft: node.isDraft,
    author: node.author ? { id: node.author.databaseId ?? null, login: node.author.login, avatarUrl: node.author.avatarUrl ?? null } : null,
    headRef: node.headRefName,
    baseRef: node.baseRefName,
    headSha: node.headRefOid,
    reviewDecision: node.reviewDecision ? (node.reviewDecision.toLowerCase() as ReviewDecision) : null,
    linkedIssues: node.closingIssuesReferences.nodes.map((i) => ({ repo: i.repository.nameWithOwner, number: i.number })),
    // Filled in separately for open PRs (see combineCi): reading the commit over GraphQL needs Contents access.
    ci: "none",
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    closedAt: node.closedAt,
    mergedAt: node.mergedAt,
  };
}

const GQL_STATE = { open: "OPEN", closed: "CLOSED", merged: "MERGED" } as const;

export function createOctokitGateway(org: string): GitHubGateway {
  const octokit = () => installationOctokitForOrg(org);

  /** CI state of a commit from the REST checks and statuses APIs. */
  async function ciFor(owner: string, repo: string, sha: string): Promise<CiState> {
    const client = await octokit();
    const [runs, combined] = await Promise.all([
      client.request("GET /repos/{owner}/{repo}/commits/{ref}/check-runs", { owner, repo, ref: sha, per_page: 100 }),
      client.request("GET /repos/{owner}/{repo}/commits/{ref}/status", { owner, repo, ref: sha }),
    ]);
    return combineCi(
      runs.data.check_runs.map((r) => ({ status: r.status, conclusion: r.conclusion ?? null })),
      { state: combined.data.state, total_count: combined.data.total_count },
    );
  }

  /** Open PRs get their CI state; for closed and merged ones it no longer matters. */
  async function withCi(owner: string, repo: string, pull: GhPull): Promise<GhPull> {
    return pull.state === "open" && pull.headSha ? { ...pull, ci: await ciFor(owner, repo, pull.headSha) } : pull;
  }

  return {
    org,

    async listOrgMembers() {
      // A personal account has no members list: the account owner is the only one.
      if ((await findInstallation(org)).kind === "user") {
        const { data } = await (await octokit()).request("GET /users/{username}", { username: org });
        return [{ id: Number(data.id), login: data.login, avatarUrl: data.avatar_url ?? null }];
      }
      const members = await composePaginateRest(await octokit(), "GET /orgs/{org}/members", { org, per_page: 100 });
      return members.map((m) => ({ id: Number(m.id), login: m.login, avatarUrl: m.avatar_url ?? null }));
    },

    async getUser(login) {
      try {
        const { data } = await (await octokit()).request("GET /users/{username}", { username: login });
        return { id: Number(data.id), login: data.login, avatarUrl: data.avatar_url ?? null };
      } catch (error) {
        if (statusOf(error) === 404) return null;
        throw error;
      }
    },

    async getUserName(login) {
      const { data } = await (await octokit()).request("GET /users/{username}", { username: login });
      return data.name ?? null;
    },

    async listOrgTeams() {
      if ((await findInstallation(org)).kind === "user") return [];
      const client = await octokit();
      const teams = await composePaginateRest(client, "GET /orgs/{org}/teams", { org, per_page: 100 });
      const result: GhTeam[] = [];
      for (const team of teams) {
        const members = await composePaginateRest(client, "GET /orgs/{org}/teams/{team_slug}/members", {
          org,
          team_slug: team.slug,
          per_page: 100,
        });
        result.push({ id: Number(team.id), slug: team.slug, name: team.name, memberIds: members.map((m) => Number(m.id)) });
      }
      return result;
    },

    async listInstallationRepos() {
      const repos = await composePaginateRest(await octokit(), "GET /installation/repositories", { per_page: 100 });
      return repos.map((r) => ({
        id: Number(r.id),
        owner: r.owner.login,
        name: r.name,
        fullName: r.full_name,
        isPrivate: r.private,
        htmlUrl: r.html_url,
        defaultBranch: r.default_branch,
      }));
    },

    async ensureLabel(owner, repo, label) {
      try {
        await (await octokit()).request("POST /repos/{owner}/{repo}/labels", { owner, repo, ...label });
        return "created";
      } catch (error) {
        // 422 = a label with that name already exists.
        if (statusOf(error) === 422) return "exists";
        throw error;
      }
    },

    async listIssuesPage(owner, repo, page, since) {
      const response = await (await octokit()).request("GET /repos/{owner}/{repo}/issues", {
        owner,
        repo,
        state: "all",
        sort: "updated",
        direction: "asc",
        per_page: PAGE_SIZE,
        page,
        ...(since ? { since: since.toISOString() } : {}),
      });
      return { items: response.data as unknown as GhIssue[], hasNext: hasNextPage(response.headers.link) };
    },

    async listCommentsPage(owner, repo, page, since) {
      const response = await (await octokit()).request("GET /repos/{owner}/{repo}/issues/comments", {
        owner,
        repo,
        sort: "updated",
        direction: "asc",
        per_page: PAGE_SIZE,
        page,
        ...(since ? { since: since.toISOString() } : {}),
      });
      return { items: response.data as unknown as GhComment[], hasNext: hasNextPage(response.headers.link) };
    },

    async createIssue(owner, repo, input) {
      const { data } = await (await octokit()).request("POST /repos/{owner}/{repo}/issues", { owner, repo, ...input });
      return data as unknown as GhIssue;
    },

    async updateIssue(owner, repo, number, input) {
      const { data } = await (await octokit()).request("PATCH /repos/{owner}/{repo}/issues/{issue_number}", {
        owner,
        repo,
        issue_number: number,
        ...input,
      });
      return data as unknown as GhIssue;
    },

    async addLabels(owner, repo, number, labels) {
      await (await octokit()).request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", {
        owner,
        repo,
        issue_number: number,
        labels,
      });
    },

    async removeLabel(owner, repo, number, label) {
      try {
        await (await octokit()).request("DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}", {
          owner,
          repo,
          issue_number: number,
          name: label,
        });
      } catch (error) {
        // 404: the label was already gone.
        if (statusOf(error) !== 404) throw error;
      }
    },

    async getIssue(owner, repo, number) {
      const { data } = await (await octokit()).request("GET /repos/{owner}/{repo}/issues/{issue_number}", {
        owner,
        repo,
        issue_number: number,
      });
      return data as unknown as GhIssue;
    },

    async createComment(owner, repo, number, body) {
      const { data } = await (await octokit()).request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
        owner,
        repo,
        issue_number: number,
        body,
      });
      return data as unknown as GhComment;
    },

    async listPullsPage(owner, repo, { states, cursor }) {
      const result = await (await octokit()).graphql<{
        repository: { pullRequests: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: GqlPull[] } } | null;
      }>(PULLS_QUERY, { owner, name: repo, states: states.map((s) => GQL_STATE[s]), cursor });
      const pulls = result.repository?.pullRequests;
      if (!pulls) return { items: [], nextCursor: null };
      const items: GhPull[] = [];
      for (const node of pulls.nodes) items.push(await withCi(owner, repo, toGhPull(node)));
      return { items, nextCursor: pulls.pageInfo.hasNextPage ? pulls.pageInfo.endCursor : null };
    },

    async getPull(owner, repo, number) {
      const result = await (await octokit()).graphql<{ repository: { pullRequest: GqlPull | null } | null }>(PULL_QUERY, {
        owner,
        name: repo,
        number,
      });
      const node = result.repository?.pullRequest;
      return node ? withCi(owner, repo, toGhPull(node)) : null;
    },
  };
}

const PAGE_SIZE = 100;


function hasNextPage(link: string | undefined): boolean {
  return Boolean(link && /rel="next"/.test(link));
}
