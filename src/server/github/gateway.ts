import { composePaginateRest } from "@octokit/plugin-paginate-rest";
import { getEnv } from "@/server/config/env";
import { installationOctokitForOrg } from "@/server/github/app";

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
  };
}

const PAGE_SIZE = 100;

function hasNextPage(link: string | undefined): boolean {
  return Boolean(link && /rel="next"/.test(link));
}
