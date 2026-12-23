import type { Types } from "mongoose";
import type { GhComment, GhIssue } from "@/server/github/gateway";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { columnFor } from "@/server/issues/status";

/**
 * Writes GitHub's view of an issue/comment into our copy. Used by import, webhooks
 * and after our own writes to GitHub, so there is one code path for all three.
 *
 * Latest edit wins: a change is applied only if its `updated_at` is not older than
 * what we already hold. Replaying the same payload is harmless.
 */
export type ApplyResult = "created" | "updated" | "stale" | "skipped";

export type RepoRef = { id: string | Types.ObjectId; projectId?: string | Types.ObjectId | null };

function person(user: { id: number; login: string; avatar_url?: string | null } | null | undefined) {
  return user ? { githubId: user.id, login: user.login, avatarUrl: user.avatar_url ?? null } : null;
}

export function labelsOf(issue: Pick<GhIssue, "labels">): Array<{ name: string; color: string }> {
  return issue.labels
    .map((label) => (typeof label === "string" ? { name: label, color: "" } : { name: label.name ?? "", color: label.color ?? "" }))
    .filter((label) => label.name !== "");
}

export function isPullRequest(issue: GhIssue): boolean {
  return issue.pull_request !== undefined && issue.pull_request !== null;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === 11000;
}

export async function applyIssue(repo: RepoRef, issue: GhIssue, now = new Date()): Promise<ApplyResult> {
  if (isPullRequest(issue)) return "skipped";
  const Issues = await getIssueModel();
  const labels = labelsOf(issue);
  const state = issue.state === "closed" ? "closed" : "open";
  const updatedAt = new Date(issue.updated_at);

  const fields = {
    repoId: repo.id,
    projectId: repo.projectId ?? null,
    nodeId: issue.node_id,
    number: issue.number,
    title: issue.title,
    body: issue.body ?? "",
    state,
    stateReason: issue.state_reason ?? null,
    column: columnFor(state, labels.map((l) => l.name)),
    labels,
    assignees: (issue.assignees ?? []).filter((a): a is NonNullable<typeof a> => a !== null).map((a) => person(a)!),
    author: person(issue.user),
    htmlUrl: issue.html_url,
    commentsCount: issue.comments ?? 0,
    milestone: issue.milestone ? { number: issue.milestone.number, title: issue.milestone.title } : null,
    githubCreatedAt: new Date(issue.created_at),
    githubUpdatedAt: updatedAt,
    closedAt: issue.closed_at ? new Date(issue.closed_at) : null,
    syncedAt: now,
  };

  try {
    const result = await Issues.updateOne(
      { githubId: issue.id, githubUpdatedAt: { $lte: updatedAt } },
      { $set: fields, $setOnInsert: { githubId: issue.id } },
      { upsert: true },
    );
    return result.upsertedCount > 0 ? "created" : "updated";
  } catch (error) {
    // The issue exists with a newer updated_at: the filter missed and the upsert hit the unique index.
    if (isDuplicateKey(error)) return "stale";
    throw error;
  }
}

export async function deleteIssue(githubId: number): Promise<void> {
  const Issues = await getIssueModel();
  const issue = await Issues.findOneAndDelete({ githubId }).lean();
  if (issue) {
    const Comments = await getCommentModel();
    await Comments.deleteMany({ repoId: issue.repoId, issueNumber: issue.number });
  }
}

export function issueNumberFromUrl(issueUrl: string): number | null {
  const match = /\/issues\/(\d+)$/.exec(issueUrl);
  return match ? Number(match[1]) : null;
}

export async function applyComment(repo: RepoRef, comment: GhComment, now = new Date()): Promise<ApplyResult> {
  const issueNumber = issueNumberFromUrl(comment.issue_url);
  if (issueNumber === null) return "skipped";
  const Comments = await getCommentModel();
  const updatedAt = new Date(comment.updated_at);
  try {
    const result = await Comments.updateOne(
      { githubId: comment.id, githubUpdatedAt: { $lte: updatedAt } },
      {
        $set: {
          repoId: repo.id,
          issueNumber,
          author: person(comment.user),
          body: comment.body ?? "",
          htmlUrl: comment.html_url,
          githubCreatedAt: new Date(comment.created_at),
          githubUpdatedAt: updatedAt,
          syncedAt: now,
        },
        $setOnInsert: { githubId: comment.id },
      },
      { upsert: true },
    );
    return result.upsertedCount > 0 ? "created" : "updated";
  } catch (error) {
    if (isDuplicateKey(error)) return "stale";
    throw error;
  }
}

export async function deleteComment(githubId: number): Promise<void> {
  const Comments = await getCommentModel();
  await Comments.deleteOne({ githubId });
}

/** A label was renamed or recoloured on GitHub: update every issue in the repo that carries it. */
export async function renameLabel(repoId: string | Types.ObjectId, from: string, to: { name: string; color: string }): Promise<number> {
  const Issues = await getIssueModel();
  const affected = await Issues.find({ repoId, "labels.name": from }).lean();
  for (const issue of affected) {
    const labels = issue.labels.map((l) => (l.name === from ? { name: to.name, color: to.color } : { name: l.name ?? "", color: l.color ?? "" }));
    await Issues.updateOne(
      { _id: issue._id },
      { $set: { labels, column: columnFor(issue.state as "open" | "closed", labels.map((l) => l.name)) } },
    );
  }
  return affected.length;
}

export async function removeLabel(repoId: string | Types.ObjectId, name: string): Promise<number> {
  const Issues = await getIssueModel();
  const affected = await Issues.find({ repoId, "labels.name": name }).lean();
  for (const issue of affected) {
    const labels = issue.labels.filter((l) => l.name !== name).map((l) => ({ name: l.name ?? "", color: l.color ?? "" }));
    await Issues.updateOne(
      { _id: issue._id },
      { $set: { labels, column: columnFor(issue.state as "open" | "closed", labels.map((l) => l.name)) } },
    );
  }
  return affected.length;
}
