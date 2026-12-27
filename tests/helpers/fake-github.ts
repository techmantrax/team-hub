import type { GhComment, GhIssue, GhPull, GhRepo, GhTeam, GhUser, GitHubGateway, LabelSpec, Page, PullPage, PullState } from "@/server/github/gateway";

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
  /** Pull requests per "owner/repo". */
  pulls = new Map<string, GhPull[]>();
  pageSize = 100;
  pullPageSize = 50;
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

  /** Extra GitHub accounts that exist but aren't org members (for invitations). */
  users: GhUser[] = [];

  async getUser(login: string) {
    this.maybeFail("getUser");
    return [...this.members, ...this.users].find((u) => u.login.toLowerCase() === login.toLowerCase()) ?? null;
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

  // ----- writes: behave like GitHub, each write bumps updated_at -----

  private clock = Date.parse("2026-12-10T00:00:00Z");
  private nextId = 10_000;
  private tick(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  private find(owner: string, repoName: string, number: number): GhIssue {
    const issue = (this.issues.get(`${owner}/${repoName}`) ?? []).find((i) => i.number === number);
    if (!issue) throw httpError(404, "Not Found");
    return issue;
  }

  private assigneesFor(logins: string[]) {
    return logins.map((login) => {
      const member = this.members.find((m) => m.login === login);
      return { id: member?.id ?? 0, login, avatar_url: member?.avatarUrl ?? null };
    });
  }

  async createIssue(owner: string, repoName: string, input: { title: string; body: string; labels: string[]; assignees: string[] }) {
    this.maybeFail("createIssue");
    const key = `${owner}/${repoName}`;
    const list = this.issues.get(key) ?? [];
    this.issues.set(key, list);
    const number = list.reduce((max, i) => Math.max(max, i.number), 0) + 1;
    const now = this.tick();
    const issue = ghIssue(this.nextId++, number, {
      title: input.title,
      body: input.body,
      labels: input.labels.map((name) => ({ name, color: "ededed" })),
      assignees: this.assigneesFor(input.assignees),
      html_url: `https://github.com/${key}/issues/${number}`,
      created_at: now,
      updated_at: now,
    });
    list.push(issue);
    return structuredClone(issue);
  }

  async updateIssue(
    owner: string,
    repoName: string,
    number: number,
    input: { title?: string; body?: string; state?: "open" | "closed"; state_reason?: string; assignees?: string[] },
  ) {
    this.maybeFail("updateIssue");
    const issue = this.find(owner, repoName, number);
    if (input.title !== undefined) issue.title = input.title;
    if (input.body !== undefined) issue.body = input.body;
    if (input.state) {
      issue.state = input.state;
      issue.state_reason = input.state_reason ?? null;
      issue.closed_at = input.state === "closed" ? this.tick() : null;
    }
    if (input.assignees) issue.assignees = this.assigneesFor(input.assignees);
    issue.updated_at = this.tick();
    return structuredClone(issue);
  }

  async addLabels(owner: string, repoName: string, number: number, labels: string[]) {
    this.maybeFail("addLabels");
    const issue = this.find(owner, repoName, number);
    for (const name of labels) issue.labels.push({ name, color: "ededed" });
    issue.updated_at = this.tick();
  }

  async removeLabel(owner: string, repoName: string, number: number, label: string) {
    this.maybeFail("removeLabel");
    const issue = this.find(owner, repoName, number);
    issue.labels = issue.labels.filter((l) => (typeof l === "string" ? l : l.name) !== label);
    issue.updated_at = this.tick();
  }

  async getIssue(owner: string, repoName: string, number: number) {
    this.maybeFail("getIssue");
    return structuredClone(this.find(owner, repoName, number));
  }

  async createComment(owner: string, repoName: string, number: number, body: string) {
    this.maybeFail("createComment");
    const issue = this.find(owner, repoName, number);
    const now = this.tick();
    issue.comments = (issue.comments ?? 0) + 1;
    issue.updated_at = now;
    const comment = ghComment(this.nextId++, number, { body, created_at: now, updated_at: now });
    const key = `${owner}/${repoName}`;
    this.comments.set(key, [...(this.comments.get(key) ?? []), comment]);
    return structuredClone(comment);
  }

  async listPullsPage(owner: string, repo: string, options: { states: PullState[]; cursor: string | null }): Promise<PullPage> {
    this.maybeFail("listPullsPage");
    const all = (this.pulls.get(`${owner}/${repo}`) ?? [])
      .filter((p) => options.states.includes(p.state))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const start = options.cursor ? Number(options.cursor) : 0;
    const items = all.slice(start, start + this.pullPageSize);
    const next = start + this.pullPageSize;
    return { items, nextCursor: next < all.length ? String(next) : null };
  }

  async getPull(owner: string, repo: string, number: number): Promise<GhPull | null> {
    this.maybeFail("getPull");
    return (this.pulls.get(`${owner}/${repo}`) ?? []).find((p) => p.number === number) ?? null;
  }

  /** Test helper: add or replace a PR. */
  setPull(owner: string, repo: string, pull: GhPull) {
    const key = `${owner}/${repo}`;
    const list = (this.pulls.get(key) ?? []).filter((p) => p.number !== pull.number);
    this.pulls.set(key, [...list, pull]);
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

export function ghPull(id: number, number: number, overrides: Partial<GhPull> = {}): GhPull {
  return {
    id,
    nodeId: `PR_${id}`,
    number,
    title: `Pull ${number}`,
    url: `https://github.com/acme/web/pull/${number}`,
    state: "open",
    draft: false,
    author: { id: 2, login: "dev1", avatarUrl: null },
    headRef: `feature/${number}`,
    baseRef: "main",
    headSha: `sha${number}`,
    reviewDecision: null,
    linkedIssues: [],
    ci: "none",
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    closedAt: null,
    mergedAt: null,
    ...overrides,
  };
}
