import type { GhComment, GhIssue, GhRepo, GhTeam, GhUser, GitHubGateway, LabelSpec, Page } from "@/server/github/gateway";

/** In-memory stand-in for GitHub. Tests set the data and can make calls fail. */
export class FakeGitHub implements GitHubGateway {
  org = "acme";
  members: GhUser[] = [];
  names = new Map<string, string>();
  teams: GhTeam[] = [];
  repos: GhRepo[] = [];
  labels = new Map<string, Set<string>>();
  issues = new Map<string, GhIssue[]>();
  comments = new Map<string, GhComment[]>();
  pageSize = 100;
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

  private pageOf<T extends { updated_at: string }>(all: T[], page: number, since?: Date): Page<T> {
    const filtered = all
      .filter((item) => !since || new Date(item.updated_at) >= since)
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    const start = (page - 1) * this.pageSize;
    return { items: filtered.slice(start, start + this.pageSize), hasNext: start + this.pageSize < filtered.length };
  }

  async listIssuesPage(owner: string, repoName: string, page: number, since?: Date) {
    this.maybeFail("listIssuesPage");
    return this.pageOf(this.issues.get(`${owner}/${repoName}`) ?? [], page, since);
  }

  async listCommentsPage(owner: string, repoName: string, page: number, since?: Date) {
    this.maybeFail("listCommentsPage");
    return this.pageOf(this.comments.get(`${owner}/${repoName}`) ?? [], page, since);
  }
}

export function ghIssue(id: number, number: number, overrides: Partial<GhIssue> = {}): GhIssue {
  return {
    id,
    node_id: `I_${id}`,
    number,
    title: `Issue ${number}`,
    body: "",
    state: "open",
    state_reason: null,
    labels: [],
    assignees: [],
    user: { id: 1, login: "boss" },
    html_url: `https://github.com/acme/web/issues/${number}`,
    comments: 0,
    milestone: null,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    closed_at: null,
    ...overrides,
  };
}

export function ghComment(id: number, issueNumber: number, overrides: Partial<GhComment> = {}): GhComment {
  return {
    id,
    issue_url: `https://api.github.com/repos/acme/web/issues/${issueNumber}`,
    html_url: `https://github.com/acme/web/issues/${issueNumber}#issuecomment-${id}`,
    body: "A comment",
    user: { id: 2, login: "dev1" },
    created_at: "2026-12-02T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
    ...overrides,
  };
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
