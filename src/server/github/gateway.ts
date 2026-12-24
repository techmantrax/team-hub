import { composePaginateRest } from "@octokit/plugin-paginate-rest";
import { getEnv } from "@/server/config/env";
import { isBypassAllowed, isDemoAllowed } from "@/server/auth/bypass-rule";
import { installationOctokitForOrg } from "@/server/github/app";
import { createDemoGateway } from "@/server/github/demo-gateway";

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

/**
 * Everything the app asks GitHub, behind one interface so services can be
 * tested with a fake and pages can show "not connected" when the app isn't set up.
 */
export interface GitHubGateway {
  org: string;
  listOrgMembers(): Promise<GhUser[]>;
  getUserName(login: string): Promise<string | null>;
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
}

export type GitHubConnection =
  | { connected: true; gateway: GitHubGateway; demo: boolean }
  | { connected: false; missing: string[] };

/**
 * The GitHub App when it is configured. Otherwise, in demo mode (DEMO_MODE=true,
 * never on production), sample repos and issues. Otherwise "not connected".
 */
export function getGitHubConnection(): GitHubConnection {
  const env = getEnv();
  const missing = [
    !env.GITHUB_APP_ID && "GITHUB_APP_ID",
    !env.GITHUB_APP_PRIVATE_KEY && "GITHUB_APP_PRIVATE_KEY",
    !env.GITHUB_ORG && "GITHUB_ORG",
  ].filter((name): name is string => Boolean(name));
  if (missing.length === 0) return { connected: true, gateway: createOctokitGateway(env.GITHUB_ORG as string), demo: false };
  if (isDemoAllowed(env)) {
    const meLogin = isBypassAllowed(env) ? env.DEV_AUTH_BYPASS_LOGIN : null;
    return { connected: true, gateway: createDemoGateway({ meLogin }), demo: true };
  }
  return { connected: false, missing };
}

function statusOf(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : undefined;
}

export function createOctokitGateway(org: string): GitHubGateway {
  const octokit = () => installationOctokitForOrg(org);

  return {
    org,

    async listOrgMembers() {
      const members = await composePaginateRest(await octokit(), "GET /orgs/{org}/members", { org, per_page: 100 });
      return members.map((m) => ({ id: Number(m.id), login: m.login, avatarUrl: m.avatar_url ?? null }));
    },

    async getUserName(login) {
      const { data } = await (await octokit()).request("GET /users/{username}", { username: login });
      return data.name ?? null;
    },

    async listOrgTeams() {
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
  };
}

const PAGE_SIZE = 100;


function hasNextPage(link: string | undefined): boolean {
  return Boolean(link && /rel="next"/.test(link));
}
