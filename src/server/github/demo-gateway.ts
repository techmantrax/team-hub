import type { Collection } from "mongodb";
import { getDb } from "@/server/db/mongo";
import {
  DEMO_ISSUES,
  DEMO_LABEL_COLOURS,
  DEMO_MEMBERS,
  DEMO_NAMES,
  DEMO_ORG,
  DEMO_REPOS,
  DEMO_TEAMS,
  type DemoPerson,
} from "@/server/github/demo-data";
import type { GhComment, GhIssue, GitHubGateway, Page } from "@/server/github/gateway";
import { STATUS_LABELS } from "@/server/issues/status";

/**
 * A stand-in for GitHub in demo mode. It keeps its own copy of the sample repos'
 * issues and comments in the `demo_github` collection, separate from the app's
 * data, so every flow (link, import, move, edit, assign, comment, create) runs
 * exactly as it would against GitHub. Nothing here ever talks to github.com.
 */

const PAGE_SIZE = 100;
const DAY = 24 * 60 * 60 * 1000;

type IssueDoc = { _id: string; kind: "issue"; repo: string; number: number; updatedAt: string; data: GhIssue };
type CommentDoc = { _id: string; kind: "comment"; repo: string; number: number; updatedAt: string; data: GhComment };
type DemoDoc = IssueDoc | CommentDoc;

export class DemoGitHubError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "DemoGitHubError";
  }
}

export const DEMO_COLLECTION = "demo_github";

function collection(): Collection<DemoDoc> {
  return getDb().collection<DemoDoc>(DEMO_COLLECTION);
}

function repoOrThrow(owner: string, name: string) {
  const found = DEMO_REPOS.find((r) => r.owner === owner && r.name === name);
  if (!found) throw new DemoGitHubError(404, `Not Found: ${owner}/${name}`);
  return found;
}

function labelColour(name: string): string {
  const status = STATUS_LABELS.find((l) => l.name.toLowerCase() === name.toLowerCase());
  return status?.color ?? DEMO_LABEL_COLOURS[name] ?? "ededed";
}

function issueUrl(repo: string, number: number) {
  return { api: `https://api.github.com/repos/${repo}/issues/${number}`, html: `https://github.com/${repo}/issues/${number}` };
}

let idCounter = 0;
/** Unique, increasing IDs for things created in demo mode (far above the seeded ranges, below 2^53). */
function newId(): number {
  idCounter = (idCounter + 1) % 1000;
  return Date.now() * 1000 + idCounter;
}

export function createDemoGateway(options: { meLogin?: string | null } = {}): GitHubGateway {
  const me = options.meLogin ? { id: 0, login: options.meLogin, avatar_url: null } : null;

  const person = (who: DemoPerson) => {
    if (who === "me") return me;
    const member = DEMO_MEMBERS.find((m) => m.login === who);
    return member ? { id: member.id, login: member.login, avatar_url: null } : null;
  };

  const byLogin = (login: string) => {
    if (me && login === me.login) return me;
    const member = DEMO_MEMBERS.find((m) => m.login === login);
    if (!member) throw new DemoGitHubError(422, `Validation Failed: ${login} can't be assigned`);
    return { id: member.id, login: member.login, avatar_url: null };
  };

  /** First use of a repo writes its sample issues, dated relative to that moment. Safe to race. */
  async function ensureSeeded(repoFullName: string): Promise<void> {
    const store = collection();
    if (await store.findOne({ repo: repoFullName }, { projection: { _id: 1 } })) return;
    const name = repoFullName.split("/")[1];
    const seeds = DEMO_ISSUES[name] ?? [];
    const now = Date.now();
    const docs: DemoDoc[] = [];
    seeds.forEach((seed, index) => {
      const at = (daysAgo: number, minutes = 0) => new Date(now - daysAgo * DAY - (index * 7 + minutes) * 60_000).toISOString();
      const urls = issueUrl(repoFullName, seed.number);
      const updated = at(seed.daysAgo);
      const labels = [...seed.labels];
      if (seed.status === "in_progress") labels.push("status: in-progress");
      if (seed.status === "review") labels.push("status: review");
      const issue: GhIssue = {
        id: 600_000 + DEMO_REPOS.findIndex((r) => r.fullName === repoFullName) * 1000 + seed.number,
        node_id: `DEMO_I_${repoFullName}_${seed.number}`,
        number: seed.number,
        title: seed.title,
        body: seed.body,
        state: seed.status === "done" ? "closed" : "open",
        state_reason: seed.status === "done" ? "completed" : null,
        labels: labels.map((l) => ({ name: l, color: labelColour(l) })),
        assignees: seed.assignees.map(person).filter((p) => p !== null),
        user: person(seed.author),
        html_url: urls.html,
        comments: seed.comments.length,
        milestone: null,
        created_at: at(seed.daysAgo + 5),
        updated_at: updated,
        closed_at: seed.status === "done" ? updated : null,
      };
      docs.push({
        _id: `${repoFullName}#${seed.number}`,
        kind: "issue",
        repo: repoFullName,
        number: seed.number,
        updatedAt: updated,
        data: issue,
      });
      seed.comments.forEach((c, i) => {
        const id = issue.id * 10 + i;
        const created = at(c.daysAgo, -5 - i);
        docs.push({
          _id: `${repoFullName}#${seed.number}/c${i}`,
          kind: "comment",
          repo: repoFullName,
          number: seed.number,
          updatedAt: created,
          data: {
            id,
            issue_url: urls.api,
            html_url: `${urls.html}#issuecomment-${id}`,
            body: c.body,
            user: person(c.author),
            created_at: created,
            updated_at: created,
          },
        });
      });
    });
    if (docs.length === 0) return;
    try {
      await store.insertMany(docs, { ordered: false });
    } catch (error) {
      // Another request seeded the same repo at the same time: the _ids collide, which is fine.
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }

  async function page<T extends DemoDoc>(
    kind: T["kind"],
    owner: string,
    name: string,
    pageNo: number,
    since?: Date,
  ): Promise<Page<T["data"]>> {
    const repo = repoOrThrow(owner, name);
    await ensureSeeded(repo.fullName);
    const filter: Record<string, unknown> = { kind, repo: repo.fullName };
    if (since) filter.updatedAt = { $gte: since.toISOString() };
    const docs = await collection()
      .find(filter)
      .sort({ updatedAt: 1, _id: 1 })
      .skip((Math.max(pageNo, 1) - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE + 1)
      .toArray();
    return { items: docs.slice(0, PAGE_SIZE).map((d) => d.data as T["data"]), hasNext: docs.length > PAGE_SIZE };
  }

  async function loadIssue(owner: string, name: string, number: number): Promise<IssueDoc> {
    const repo = repoOrThrow(owner, name);
    await ensureSeeded(repo.fullName);
    const doc = await collection().findOne({ _id: `${repo.fullName}#${number}`, kind: "issue" });
    if (!doc) throw new DemoGitHubError(404, `Not Found: issue #${number}`);
    return doc as IssueDoc;
  }

  async function saveIssue(doc: IssueDoc, change: (issue: GhIssue) => void): Promise<GhIssue> {
    const issue = structuredClone(doc.data);
    change(issue);
    issue.updated_at = new Date().toISOString();
    await collection().updateOne({ _id: doc._id }, { $set: { data: issue, updatedAt: issue.updated_at } });
    return issue;
  }

  return {
    org: DEMO_ORG,
    async listOrgMembers() {
      return me ? [...DEMO_MEMBERS, { id: 0, login: me.login, avatarUrl: null }] : DEMO_MEMBERS;
    },
    async getUserName(login) {
      return DEMO_NAMES[login] ?? null;
    },
    async listOrgTeams() {
      return DEMO_TEAMS;
    },
    async listInstallationRepos() {
      return DEMO_REPOS;
    },
    async ensureLabel(owner, name) {
      repoOrThrow(owner, name);
      return "exists";
    },
    listIssuesPage(owner, name, pageNo, since) {
      return page<IssueDoc>("issue", owner, name, pageNo, since);
    },
    listCommentsPage(owner, name, pageNo, since) {
      return page<CommentDoc>("comment", owner, name, pageNo, since);
    },
    async createIssue(owner, name, input) {
      const repo = repoOrThrow(owner, name);
      await ensureSeeded(repo.fullName);
      const last = await collection().find({ repo: repo.fullName, kind: "issue" }).sort({ number: -1 }).limit(1).next();
      const number = (last?.number ?? 0) + 1;
      const now = new Date().toISOString();
      const urls = issueUrl(repo.fullName, number);
      const issue: GhIssue = {
        id: newId(),
        node_id: `DEMO_I_${repo.fullName}_${number}`,
        number,
        title: input.title,
        body: input.body,
        state: "open",
        state_reason: null,
        labels: input.labels.map((l) => ({ name: l, color: labelColour(l) })),
        assignees: input.assignees.map(byLogin),
        user: me ?? { id: DEMO_MEMBERS[0].id, login: DEMO_MEMBERS[0].login, avatar_url: null },
        html_url: urls.html,
        comments: 0,
        milestone: null,
        created_at: now,
        updated_at: now,
        closed_at: null,
      };
      await collection().insertOne({
        _id: `${repo.fullName}#${number}`,
        kind: "issue",
        repo: repo.fullName,
        number,
        updatedAt: now,
        data: issue,
      });
      return issue;
    },
    async updateIssue(owner, name, number, input) {
      const doc = await loadIssue(owner, name, number);
      const assignees = input.assignees?.map(byLogin);
      return saveIssue(doc, (issue) => {
        if (input.title !== undefined) issue.title = input.title;
        if (input.body !== undefined) issue.body = input.body;
        if (assignees) issue.assignees = assignees;
        if (input.state) {
          issue.state = input.state;
          issue.state_reason = input.state_reason ?? null;
          issue.closed_at = input.state === "closed" ? new Date().toISOString() : null;
        }
      });
    },
    async addLabels(owner, name, number, labels) {
      const doc = await loadIssue(owner, name, number);
      await saveIssue(doc, (issue) => {
        const have = new Set(issue.labels.map((l) => (typeof l === "string" ? l : (l.name ?? "")).toLowerCase()));
        for (const label of labels)
          if (!have.has(label.toLowerCase())) issue.labels.push({ name: label, color: labelColour(label) });
      });
    },
    async removeLabel(owner, name, number, label) {
      const doc = await loadIssue(owner, name, number);
      await saveIssue(doc, (issue) => {
        issue.labels = issue.labels.filter(
          (l) => (typeof l === "string" ? l : (l.name ?? "")).toLowerCase() !== label.toLowerCase(),
        );
      });
    },
    async getIssue(owner, name, number) {
      return (await loadIssue(owner, name, number)).data;
    },
    async createComment(owner, name, number, body) {
      const doc = await loadIssue(owner, name, number);
      const now = new Date().toISOString();
      const id = newId();
      const urls = issueUrl(doc.repo, number);
      const comment: GhComment = {
        id,
        issue_url: urls.api,
        html_url: `${urls.html}#issuecomment-${id}`,
        body,
        user: me ?? { id: DEMO_MEMBERS[0].id, login: DEMO_MEMBERS[0].login, avatar_url: null },
        created_at: now,
        updated_at: now,
      };
      await collection().insertOne({
        _id: `${doc.repo}#${number}/c${id}`,
        kind: "comment",
        repo: doc.repo,
        number,
        updatedAt: now,
        data: comment,
      });
      await saveIssue(doc, (issue) => {
        issue.comments = (issue.comments ?? 0) + 1;
      });
      return comment;
    },
  };
}
