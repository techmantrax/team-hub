import { isValidObjectId, Types } from "mongoose";
import { z } from "zod";
import type { GitHubGateway, GhIssue } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { applyComment, applyIssue } from "@/server/issues/apply";
import { getCommentModel, getIssueModel, type IssueDoc } from "@/server/issues/issue.model";
import { COLUMNS, isStatusLabel, labelFor, type Column } from "@/server/issues/status";
import { logger, type Logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { pullSummariesFor, type PullSummary } from "@/server/pulls/pulls.service";
import { recordSyncEvent } from "@/server/sync/sync-log";
import { PRODUCT_NAME } from "@/lib/brand";

export type IssuePerson = { githubId: number; login: string; avatarUrl: string | null };

export type IssueCard = {
  id: string;
  repoId: string;
  repoName: string;
  number: number;
  title: string;
  state: "open" | "closed";
  column: Column;
  labels: Array<{ name: string; color: string }>;
  assignees: IssuePerson[];
  commentsCount: number;
  htmlUrl: string;
  updatedAt: Date;
  /** Pull requests that close this issue. Only filled on the board. */
  pulls?: PullSummary;
};

export type IssueDetail = IssueCard & {
  body: string;
  author: IssuePerson | null;
  createdAt: Date;
  closedAt: Date | null;
  projectId: string | null;
  comments: Array<{ id: string; author: IssuePerson | null; body: string; createdAt: Date; htmlUrl: string }>;
};

type StoredIssue = IssueDoc & { _id: Types.ObjectId };

function requireActive(actor: Person): void {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
}

function toCard(doc: StoredIssue, repoNames: Map<string, string>): IssueCard {
  return {
    id: doc._id.toString(),
    repoId: doc.repoId.toString(),
    repoName: repoNames.get(doc.repoId.toString()) ?? "",
    number: doc.number,
    title: doc.title,
    state: doc.state as "open" | "closed",
    column: doc.column as Column,
    labels: (doc.labels ?? []).map((l) => ({ name: l.name ?? "", color: l.color ?? "" })),
    assignees: (doc.assignees ?? []).map((a) => ({ githubId: a.githubId, login: a.login, avatarUrl: a.avatarUrl ?? null })),
    commentsCount: doc.commentsCount ?? 0,
    htmlUrl: doc.htmlUrl,
    updatedAt: doc.githubUpdatedAt,
  };
}

async function repoNamesFor(projectId: string): Promise<Map<string, string>> {
  const Repos = await getRepoModel();
  const repos = await Repos.find({ projectId }, { name: 1 }).lean();
  return new Map(repos.map((r) => [r._id.toString(), r.name]));
}

// ---------- reading ----------

export type BoardFilters = { assignee?: number | "none"; repoId?: string; q?: string };
export type Board = Record<Column, IssueCard[]> & { doneShownSince: Date };

/** How far back the Done column reaches, so it doesn't grow forever. */
const DONE_WINDOW_DAYS = 14;

export async function getBoard(actor: Person, projectId: string, filters: BoardFilters = {}): Promise<Board> {
  requireActive(actor);
  const Issues = await getIssueModel();
  const repoNames = await repoNamesFor(projectId);
  const doneSince = new Date(Date.now() - DONE_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const filter: Record<string, unknown> = {
    projectId: new Types.ObjectId(projectId),
    $or: [{ state: "open" }, { state: "closed", closedAt: { $gte: doneSince } }],
  };
  if (filters.assignee === "none") filter.assignees = { $size: 0 };
  else if (typeof filters.assignee === "number") filter["assignees.githubId"] = filters.assignee;
  if (filters.repoId && isValidObjectId(filters.repoId)) filter.repoId = new Types.ObjectId(filters.repoId);
  if (filters.q?.trim()) {
    const q = filters.q.trim();
    const asNumber = Number(q.replace(/^#/, ""));
    filter.$and = [
      {
        $or: [
          { title: { $regex: escapeRegex(q), $options: "i" } },
          ...(Number.isInteger(asNumber) && asNumber > 0 ? [{ number: asNumber }] : []),
        ],
      },
    ];
  }

  const docs = await Issues.find(filter).sort({ githubUpdatedAt: -1 }).limit(1000).lean();
  const summaries = await pullSummariesFor(docs.map((d) => ({ repoId: d.repoId.toString(), number: d.number })));
  const board = { todo: [], in_progress: [], review: [], done: [], doneShownSince: doneSince } as Board;
  for (const doc of docs) {
    const card = toCard(doc as StoredIssue, repoNames);
    const pulls = summaries.get(`${card.repoId}#${card.number}`);
    board[doc.column as Column].push(pulls ? { ...card, pulls } : card);
  }
  return board;
}

export async function getIssueDetail(actor: Person, projectId: string, issueId: string): Promise<IssueDetail> {
  requireActive(actor);
  const Issues = await getIssueModel();
  const doc = isValidObjectId(issueId) ? await Issues.findOne({ _id: issueId, projectId }).lean() : null;
  if (!doc) throw new AppError(404, "NOT_FOUND", "Issue not found.");
  const repoNames = await repoNamesFor(projectId);
  const Comments = await getCommentModel();
  const comments = await Comments.find({ repoId: doc.repoId, issueNumber: doc.number }).sort({ githubCreatedAt: 1 }).lean();
  return {
    ...toCard(doc as StoredIssue, repoNames),
    body: doc.body ?? "",
    author: doc.author ? { githubId: doc.author.githubId, login: doc.author.login, avatarUrl: doc.author.avatarUrl ?? null } : null,
    createdAt: doc.githubCreatedAt,
    closedAt: doc.closedAt ?? null,
    projectId: doc.projectId ? doc.projectId.toString() : null,
    comments: comments.map((c) => ({
      id: c._id.toString(),
      author: c.author ? { githubId: c.author.githubId, login: c.author.login, avatarUrl: c.author.avatarUrl ?? null } : null,
      body: c.body ?? "",
      createdAt: c.githubCreatedAt,
      htmlUrl: c.htmlUrl,
    })),
  };
}

export type PersonWorkload = {
  person: IssuePerson;
  counts: Record<Exclude<Column, "done">, number>;
  doneLast14Days: number;
  active: IssueCard[];
  lastActivityAt: Date | null;
};

export type MyIssue = IssueCard & { projectId: string; projectSlug: string; projectName: string };

/**
 * Open issues assigned to the person, across every active project, newest change first.
 * Issues in unlinked repos or archived projects are left out.
 */
export async function listMyOpenIssues(actor: Person, limit = 50): Promise<MyIssue[]> {
  requireActive(actor);
  const Issues = await getIssueModel();
  const docs = await Issues.find({ "assignees.githubId": actor.githubId, state: "open", projectId: { $ne: null } })
    .sort({ githubUpdatedAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 200))
    .lean();
  if (docs.length === 0) return [];

  const projectIds = [...new Set(docs.map((d) => d.projectId!.toString()))];
  const Projects = await getProjectModel();
  const projects = await Projects.find({ _id: { $in: projectIds }, archivedAt: null }, { name: 1, slug: 1 }).lean();
  const projectById = new Map(projects.map((p) => [p._id.toString(), p]));

  const Repos = await getRepoModel();
  const repoIds = [...new Set(docs.map((d) => d.repoId.toString()))];
  const repos = await Repos.find({ _id: { $in: repoIds } }, { name: 1 }).lean();
  const repoNames = new Map(repos.map((r) => [r._id.toString(), r.name]));

  const result: MyIssue[] = [];
  for (const doc of docs) {
    const project = projectById.get(doc.projectId!.toString());
    if (!project) continue;
    const card = toCard(doc as StoredIssue, repoNames);
    result.push({ ...card, projectId: project._id.toString(), projectSlug: project.slug, projectName: project.name });
  }
  return result;
}

/** "Who's on what": open work per assignee, with what they're actively on and when they last touched it. */
export async function getWorkload(actor: Person, projectId: string): Promise<{ people: PersonWorkload[]; unassignedOpen: number }> {
  const board = await getBoard(actor, projectId);
  const byPerson = new Map<number, PersonWorkload>();
  const entry = (p: IssuePerson) => {
    let w = byPerson.get(p.githubId);
    if (!w) {
      w = { person: p, counts: { todo: 0, in_progress: 0, review: 0 }, doneLast14Days: 0, active: [], lastActivityAt: null };
      byPerson.set(p.githubId, w);
    }
    return w;
  };

  let unassignedOpen = 0;
  for (const column of COLUMNS) {
    for (const card of board[column]) {
      if (card.assignees.length === 0 && column !== "done") unassignedOpen += 1;
      for (const assignee of card.assignees) {
        const w = entry(assignee);
        if (column === "done") w.doneLast14Days += 1;
        else w.counts[column] += 1;
        if (column === "in_progress" || column === "review") w.active.push(card);
        if (!w.lastActivityAt || card.updatedAt > w.lastActivityAt) w.lastActivityAt = card.updatedAt;
      }
    }
  }

  // Comments they wrote on this project's issues also count as activity.
  const Comments = await getCommentModel();
  const repoIds = [...(await repoNamesFor(projectId)).keys()].map((id) => new Types.ObjectId(id));
  const latestComments = await Comments.aggregate<{ _id: number; at: Date }>([
    { $match: { repoId: { $in: repoIds }, "author.githubId": { $in: [...byPerson.keys()] } } },
    { $group: { _id: "$author.githubId", at: { $max: "$githubCreatedAt" } } },
  ]);
  for (const { _id, at } of latestComments) {
    const w = byPerson.get(_id);
    if (w && (!w.lastActivityAt || at > w.lastActivityAt)) w.lastActivityAt = at;
  }

  const people = [...byPerson.values()].sort(
    (a, b) => b.counts.in_progress + b.counts.review - (a.counts.in_progress + a.counts.review) || a.person.login.localeCompare(b.person.login),
  );
  return { people, unassignedOpen };
}

// ---------- writing (GitHub first, then our copy) ----------

const titleSchema = z.string().trim().min(1, "Title is required.").max(256, "Title must be 256 characters or fewer.");
const bodySchema = z.string().max(60000, "Text is too long.");

function parse<T>(schema: z.ZodType<T>, value: unknown, field: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(400, "INVALID_INPUT", result.error.issues[0].message, field);
  return result.data;
}

/** Issues and comments written from the workspace show the app as author on GitHub, so we add who really wrote them. */
export function withAttribution(body: string, actor: Person): string {
  const who = actor.name ? `${actor.name} (${actor.login})` : actor.login;
  return `${body.trim()}\n\n<sub>Written in ${PRODUCT_NAME} by ${who}</sub>`.trim();
}

type RepoTarget = { id: string; owner: string; name: string; fullName: string; projectId: string | null };

async function loadRepo(repoId: string, projectId: string): Promise<RepoTarget> {
  const Repos = await getRepoModel();
  const repo = isValidObjectId(repoId) ? await Repos.findOne({ _id: repoId, projectId }).lean() : null;
  if (!repo) throw new AppError(404, "NOT_FOUND", "Repo is not linked to this project.", "repoId");
  return { id: repo._id.toString(), owner: repo.owner, name: repo.name, fullName: repo.fullName, projectId };
}

async function loadIssueForWrite(projectId: string, issueId: string) {
  const Issues = await getIssueModel();
  const issue = isValidObjectId(issueId) ? await Issues.findOne({ _id: issueId, projectId }).lean() : null;
  if (!issue) throw new AppError(404, "NOT_FOUND", "Issue not found.");
  const repo = await loadRepo(issue.repoId.toString(), projectId);
  return { issue, repo };
}

/** Runs a GitHub write; logs it either way. Failures become a 502 the user can read. */
async function writeToGitHub<T>(
  what: string,
  repo: RepoTarget,
  actor: Person,
  log: Logger,
  work: () => Promise<T>,
): Promise<T> {
  try {
    const result = await work();
    await recordSyncEvent({ kind: "write", direction: "out", status: "ok", repoId: repo.id, subject: repo.fullName, actor: actor.id, message: what });
    return result;
  } catch (error) {
    await recordSyncEvent({
      kind: "write",
      direction: "out",
      status: "failed",
      repoId: repo.id,
      subject: repo.fullName,
      actor: actor.id,
      message: what,
      error,
    });
    log.error({ event: "github_write_failed", what, repo: repo.fullName, err: error }, "GitHub write failed");
    throw new AppError(502, "GITHUB_WRITE_FAILED", "GitHub did not accept the change. Nothing was saved; please try again.");
  }
}

async function applyFromGitHub(repo: RepoTarget, issue: GhIssue): Promise<string> {
  await applyIssue({ id: repo.id, projectId: repo.projectId }, issue);
  const Issues = await getIssueModel();
  const doc = await Issues.findOne({ githubId: issue.id }, { _id: 1 }).lean();
  return doc!._id.toString();
}

export async function createIssue(
  actor: Person,
  gh: GitHubGateway,
  projectId: string,
  input: { repoId: string; title: unknown; body?: unknown; column?: unknown; assignees?: string[] },
  log: Logger = logger,
): Promise<string> {
  requireActive(actor);
  const title = parse(titleSchema, input.title, "title");
  const body = parse(bodySchema, input.body ?? "", "body");
  const column = parse(z.enum(COLUMNS), input.column ?? "todo", "column");
  const repo = await loadRepo(input.repoId, projectId);

  const created = await writeToGitHub(`Created issue "${title}"`, repo, actor, log, async () => {
    const issue = await gh.createIssue(repo.owner, repo.name, {
      title,
      body: withAttribution(body, actor),
      labels: column === "done" ? [] : [labelFor(column)],
      assignees: input.assignees ?? [],
    });
    return column === "done" ? gh.updateIssue(repo.owner, repo.name, issue.number, { state: "closed", state_reason: "completed" }) : issue;
  });
  return applyFromGitHub(repo, created);
}

export async function editIssue(
  actor: Person,
  gh: GitHubGateway,
  projectId: string,
  issueId: string,
  input: { title: unknown; body: unknown },
  log: Logger = logger,
): Promise<void> {
  requireActive(actor);
  const title = parse(titleSchema, input.title, "title");
  const body = parse(bodySchema, input.body ?? "", "body");
  const { issue, repo } = await loadIssueForWrite(projectId, issueId);
  const updated = await writeToGitHub(`Edited #${issue.number}`, repo, actor, log, () =>
    gh.updateIssue(repo.owner, repo.name, issue.number, { title, body }),
  );
  await applyFromGitHub(repo, updated);
}

/**
 * Moves a card. Done ⇄ open is GitHub's closed/open state; the other columns are status labels.
 * Only status labels are touched, so labels someone else added on GitHub are kept.
 */
export async function moveIssue(
  actor: Person,
  gh: GitHubGateway,
  projectId: string,
  issueId: string,
  rawColumn: unknown,
  log: Logger = logger,
): Promise<void> {
  requireActive(actor);
  const column = parse(z.enum(COLUMNS), rawColumn, "column");
  const { issue, repo } = await loadIssueForWrite(projectId, issueId);
  if (issue.column === column) return;

  const fresh = await writeToGitHub(`Moved #${issue.number} to ${column}`, repo, actor, log, async () => {
    if (column === "done") {
      return gh.updateIssue(repo.owner, repo.name, issue.number, { state: "closed", state_reason: "completed" });
    }
    if (issue.state === "closed") {
      await gh.updateIssue(repo.owner, repo.name, issue.number, { state: "open", state_reason: "reopened" });
    }
    const target = labelFor(column);
    const current = (issue.labels ?? []).map((l) => l.name ?? "").filter(isStatusLabel);
    for (const name of current) {
      if (name.toLowerCase() !== target.toLowerCase()) await gh.removeLabel(repo.owner, repo.name, issue.number, name);
    }
    if (!current.some((name) => name.toLowerCase() === target.toLowerCase())) {
      await gh.addLabels(repo.owner, repo.name, issue.number, [target]);
    }
    return gh.getIssue(repo.owner, repo.name, issue.number);
  });
  await applyFromGitHub(repo, fresh);
}

export async function setAssignees(
  actor: Person,
  gh: GitHubGateway,
  projectId: string,
  issueId: string,
  logins: string[],
  log: Logger = logger,
): Promise<void> {
  requireActive(actor);
  const clean = [...new Set(logins.map((l) => l.trim()).filter(Boolean))];
  if (clean.length > 10) throw new AppError(400, "INVALID_INPUT", "GitHub allows at most 10 assignees.", "assignees");
  const { issue, repo } = await loadIssueForWrite(projectId, issueId);
  const updated = await writeToGitHub(`Assigned #${issue.number}`, repo, actor, log, () =>
    gh.updateIssue(repo.owner, repo.name, issue.number, { assignees: clean }),
  );
  await applyFromGitHub(repo, updated);
}

export async function addComment(
  actor: Person,
  gh: GitHubGateway,
  projectId: string,
  issueId: string,
  rawBody: unknown,
  log: Logger = logger,
): Promise<void> {
  requireActive(actor);
  const body = parse(bodySchema.pipe(z.string().trim().min(1, "Write something first.")), rawBody, "body");
  const { issue, repo } = await loadIssueForWrite(projectId, issueId);
  const comment = await writeToGitHub(`Commented on #${issue.number}`, repo, actor, log, () =>
    gh.createComment(repo.owner, repo.name, issue.number, withAttribution(body, actor)),
  );
  await applyComment({ id: repo.id, projectId }, comment);
  await (await getIssueModel()).updateOne({ _id: issue._id }, { $inc: { commentsCount: 1 } });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
