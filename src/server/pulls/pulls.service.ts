import { isValidObjectId, Types } from "mongoose";
import type { CiState, PullState, ReviewDecision } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { getIssueModel } from "@/server/issues/issue.model";
import type { Person } from "@/server/people/people.service";
import { getRepoModel } from "@/server/projects/project.model";
import { getPullModel, type PullDoc } from "@/server/pulls/pull.model";

export type PullCard = {
  id: string;
  repoName: string;
  number: number;
  title: string;
  htmlUrl: string;
  state: PullState;
  draft: boolean;
  author: { login: string; avatarUrl: string | null } | null;
  headRef: string;
  baseRef: string;
  reviewDecision: ReviewDecision;
  ci: CiState;
  linkedIssueNumbers: number[];
  updatedAt: Date;
};

/** What a board card shows about its PRs. */
export type PullSummary = { total: number; open: number; merged: number; ci: CiState };

export type PullFilter = "open" | "merged" | "closed" | "all";

type StoredPull = PullDoc & { _id: Types.ObjectId };

function requireActive(actor: Person): void {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
}

function toCard(doc: StoredPull, repoNames: Map<string, string>): PullCard {
  return {
    id: doc._id.toString(),
    repoName: repoNames.get(doc.repoId.toString()) ?? "",
    number: doc.number,
    title: doc.title,
    htmlUrl: doc.htmlUrl,
    state: doc.state as PullState,
    draft: Boolean(doc.draft),
    author: doc.author?.login ? { login: doc.author.login, avatarUrl: doc.author.avatarUrl ?? null } : null,
    headRef: doc.headRef ?? "",
    baseRef: doc.baseRef ?? "",
    reviewDecision: (doc.reviewDecision ?? null) as ReviewDecision,
    ci: (doc.ci ?? "none") as CiState,
    linkedIssueNumbers: doc.linkedIssueNumbers ?? [],
    updatedAt: doc.githubUpdatedAt,
  };
}

async function repoNamesFor(repoIds: Array<Types.ObjectId | string>): Promise<Map<string, string>> {
  const Repos = await getRepoModel();
  const repos = await Repos.find({ _id: { $in: repoIds } }, { name: 1 }).lean();
  return new Map(repos.map((r) => [r._id.toString(), r.name]));
}

/** A project's pull requests, newest change first. */
export async function listProjectPulls(actor: Person, projectId: string, filter: PullFilter = "open"): Promise<PullCard[]> {
  requireActive(actor);
  if (!isValidObjectId(projectId)) throw new AppError(404, "NOT_FOUND", "Project not found.");
  const Pulls = await getPullModel();
  const query: Record<string, unknown> = { projectId: new Types.ObjectId(projectId) };
  if (filter !== "all") query.state = filter;
  const docs = await Pulls.find(query).sort({ githubUpdatedAt: -1 }).limit(300).lean();
  const names = await repoNamesFor([...new Set(docs.map((d) => d.repoId.toString()))]);
  return docs.map((d) => toCard(d as StoredPull, names));
}

/** Count of a project's PRs per state, for the filter tabs. */
export async function countProjectPulls(actor: Person, projectId: string): Promise<Record<PullFilter, number>> {
  requireActive(actor);
  const counts: Record<PullFilter, number> = { open: 0, merged: 0, closed: 0, all: 0 };
  if (!isValidObjectId(projectId)) return counts;
  const Pulls = await getPullModel();
  const rows = await Pulls.aggregate<{ _id: PullState; n: number }>([
    { $match: { projectId: new Types.ObjectId(projectId) } },
    { $group: { _id: "$state", n: { $sum: 1 } } },
  ]);
  for (const row of rows) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }
  return counts;
}

/** PRs that close this issue (same repo). */
export async function listPullsForIssue(actor: Person, projectId: string, issueId: string): Promise<PullCard[]> {
  requireActive(actor);
  const Issues = await getIssueModel();
  const issue = isValidObjectId(issueId)
    ? await Issues.findOne({ _id: issueId, projectId }, { repoId: 1, number: 1 }).lean()
    : null;
  if (!issue) throw new AppError(404, "NOT_FOUND", "Issue not found.");
  const Pulls = await getPullModel();
  const docs = await Pulls.find({ repoId: issue.repoId, linkedIssueNumbers: issue.number }).sort({ githubUpdatedAt: -1 }).lean();
  const names = await repoNamesFor([issue.repoId]);
  return docs.map((d) => toCard(d as StoredPull, names));
}

const CI_WEIGHT: Record<CiState, number> = { failure: 3, pending: 2, success: 1, none: 0 };

/** The most urgent CI state: one failing check outweighs everything else. */
export function worstCi(states: CiState[]): CiState {
  return states.reduce<CiState>((worst, s) => (CI_WEIGHT[s] > CI_WEIGHT[worst] ? s : worst), "none");
}

/** Per issue ("repoId#number"): how many PRs close it, and the worst CI among the open ones. */
export async function pullSummariesFor(issues: Array<{ repoId: string; number: number }>): Promise<Map<string, PullSummary>> {
  const summaries = new Map<string, PullSummary>();
  if (issues.length === 0) return summaries;
  const byRepo = new Map<string, number[]>();
  for (const { repoId, number } of issues) byRepo.set(repoId, [...(byRepo.get(repoId) ?? []), number]);
  const Pulls = await getPullModel();
  const docs = await Pulls.find(
    {
      $or: [...byRepo].map(([repoId, numbers]) => ({ repoId: new Types.ObjectId(repoId), linkedIssueNumbers: { $in: numbers } })),
    },
    { repoId: 1, linkedIssueNumbers: 1, state: 1, ci: 1 },
  ).lean();
  const ciByIssue = new Map<string, CiState[]>();
  for (const doc of docs) {
    const wanted = new Set(byRepo.get(doc.repoId.toString()) ?? []);
    for (const number of doc.linkedIssueNumbers ?? []) {
      if (!wanted.has(number)) continue;
      const key = `${doc.repoId.toString()}#${number}`;
      const summary = summaries.get(key) ?? { total: 0, open: 0, merged: 0, ci: "none" as CiState };
      summary.total += 1;
      if (doc.state === "open") {
        summary.open += 1;
        ciByIssue.set(key, [...(ciByIssue.get(key) ?? []), (doc.ci ?? "none") as CiState]);
      }
      if (doc.state === "merged") summary.merged += 1;
      summaries.set(key, summary);
    }
  }
  for (const [key, states] of ciByIssue) summaries.get(key)!.ci = worstCi(states);
  return summaries;
}
