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
  };
}
