import type { GhRepo, GhTeam, GhUser, GitHubGateway, LabelSpec } from "@/server/github/gateway";

/** In-memory stand-in for GitHub. Tests set the data and can make calls fail. */
export class FakeGitHub implements GitHubGateway {
  org = "acme";
  members: GhUser[] = [];
  names = new Map<string, string>();
  teams: GhTeam[] = [];
  repos: GhRepo[] = [];
  labels = new Map<string, Set<string>>();
  failNext: Partial<Record<keyof GitHubGateway, Error>> = {};
  calls: string[] = [];

  private maybeFail(method: keyof GitHubGateway) {
    this.calls.push(method);
    const error = this.failNext[method];
    if (error) {
      delete this.failNext[method];
      throw error;
    }
  }

  async listOrgMembers() {
    this.maybeFail("listOrgMembers");
    return this.members;
  }

  async getUserName(login: string) {
    this.maybeFail("getUserName");
    return this.names.get(login) ?? null;
  }

  async listOrgTeams() {
    this.maybeFail("listOrgTeams");
    return this.teams;
  }

  async listInstallationRepos() {
    this.maybeFail("listInstallationRepos");
    return this.repos;
  }

  async ensureLabel(owner: string, repo: string, label: LabelSpec) {
    this.maybeFail("ensureLabel");
    const key = `${owner}/${repo}`;
    const set = this.labels.get(key) ?? new Set<string>();
    this.labels.set(key, set);
    if (set.has(label.name)) return "exists" as const;
    set.add(label.name);
    return "created" as const;
  }
}

export function repo(id: number, name: string, owner = "acme"): GhRepo {
  return {
    id,
    owner,
    name,
    fullName: `${owner}/${name}`,
    isPrivate: true,
    htmlUrl: `https://github.com/${owner}/${name}`,
    defaultBranch: "main",
  };
}

export function httpError(status: number, message = `HTTP ${status}`): Error {
  return Object.assign(new Error(message), { status });
}
