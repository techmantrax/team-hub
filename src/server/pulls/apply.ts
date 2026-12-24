import type { GhPull } from "@/server/github/gateway";
import type { ApplyResult, RepoRef } from "@/server/issues/apply";
import { getPullModel } from "@/server/pulls/pull.model";

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === 11000;
}

/**
 * Writes GitHub's view of a PR into our copy. Used by import and webhooks.
 *
 * - PR fields: the newest `updatedAt` wins, so replays and out-of-order deliveries are harmless.
 * - CI: a result belongs to one head commit. It is kept only if it is for the PR's current
 *   head and was read no earlier than the result we hold; a result for an older commit is dropped.
 */
export async function applyPull(
  repo: RepoRef & { fullName: string },
  pull: GhPull,
  fetchedAt = new Date(),
): Promise<ApplyResult> {
  const Pulls = await getPullModel();
  const updatedAt = new Date(pull.updatedAt);
  const ownRepo = repo.fullName.toLowerCase();
  const fields = {
    repoId: repo.id,
    projectId: repo.projectId ?? null,
    nodeId: pull.nodeId,
    number: pull.number,
    title: pull.title,
    htmlUrl: pull.url,
    state: pull.state,
    draft: pull.draft,
    author: pull.author ? { githubId: pull.author.id, login: pull.author.login, avatarUrl: pull.author.avatarUrl } : null,
    headRef: pull.headRef,
    baseRef: pull.baseRef,
    headSha: pull.headSha,
    reviewDecision: pull.reviewDecision,
    linkedIssueNumbers: [...new Set(pull.linkedIssues.filter((i) => i.repo.toLowerCase() === ownRepo).map((i) => i.number))],
    githubCreatedAt: new Date(pull.createdAt),
    githubUpdatedAt: updatedAt,
    closedAt: pull.closedAt ? new Date(pull.closedAt) : null,
    mergedAt: pull.mergedAt ? new Date(pull.mergedAt) : null,
    syncedAt: fetchedAt,
  };

  let result: ApplyResult;
  try {
    const written = await Pulls.updateOne(
      { githubId: pull.id, githubUpdatedAt: { $lte: updatedAt } },
      { $set: fields, $setOnInsert: { githubId: pull.id } },
      { upsert: true },
    );
    result = written.upsertedCount > 0 ? "created" : "updated";
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    result = "stale";
  }

  // CI, even when the PR itself was stale: checks finish without the PR being updated.
  await Pulls.updateOne(
    {
      githubId: pull.id,
      headSha: pull.headSha,
      $or: [{ ciCheckedAt: null }, { ciCheckedAt: { $lte: fetchedAt } }, { ciSha: { $ne: pull.headSha } }],
    },
    { $set: { ci: pull.ci, ciSha: pull.headSha, ciCheckedAt: fetchedAt } },
  );
  return result;
}
