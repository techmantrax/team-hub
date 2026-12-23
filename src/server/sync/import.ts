import { isValidObjectId } from "mongoose";
import type { GitHubGateway } from "@/server/github/gateway";
import { applyComment, applyIssue, type ApplyResult } from "@/server/issues/apply";
import { logger, type Logger } from "@/server/log/logger";
import { getRepoModel } from "@/server/projects/project.model";
import { recordSyncEvent } from "@/server/sync/sync-log";

/**
 * Runs one named unit of work. In Inngest each step is retried on its own and
 * remembered once done; inline it simply runs. Return values must be JSON.
 */
export type StepRunner = <T>(id: string, work: () => Promise<T>) => Promise<T>;
export const runInline: StepRunner = (_id, work) => work();

type Counts = Record<ApplyResult, number>;
const zero = (): Counts => ({ created: 0, updated: 0, stale: 0, skipped: 0 });

/** Safety stop: 200 pages × 100 = 20,000 issues per run. A later run continues from `since`. */
const MAX_PAGES = 200;

/**
 * Pulls a repo's issues and comments from GitHub into our copy.
 * Full import when `since` is empty; otherwise only what changed since then.
 */
export async function importRepo(
  repoId: string,
  gh: GitHubGateway,
  options: { since?: string | null; actor?: string; step?: StepRunner; log?: Logger } = {},
): Promise<{ issues: Counts; comments: Counts }> {
  const step = options.step ?? runInline;
  const log = options.log ?? logger;
  const actor = options.actor ?? "system";
  const since = options.since ? new Date(options.since) : undefined;

  const repo = await step("load-repo", async () => {
    const Repos = await getRepoModel();
    const doc = isValidObjectId(repoId) ? await Repos.findById(repoId).lean() : null;
    if (!doc) return null;
    await Repos.updateOne({ _id: doc._id }, { $set: { syncState: "importing" } });
    return {
      id: doc._id.toString(),
      owner: doc.owner,
      name: doc.name,
      fullName: doc.fullName,
      projectId: doc.projectId ? doc.projectId.toString() : null,
      startedAt: new Date().toISOString(),
    };
  });
  if (!repo) {
    log.warn({ event: "import_skipped", repo_id: repoId }, "repo not found");
    return { issues: zero(), comments: zero() };
  }
  const ref = { id: repo.id, projectId: repo.projectId };

  const issues = zero();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await step(`issues-page-${page}`, async () => {
      const { items, hasNext } = await gh.listIssuesPage(repo.owner, repo.name, page, since);
      const counts = zero();
      for (const item of items) counts[await applyIssue(ref, item)] += 1;
      return { counts, hasNext };
    });
    add(issues, result.counts);
    if (!result.hasNext) break;
  }

  const comments = zero();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await step(`comments-page-${page}`, async () => {
      const { items, hasNext } = await gh.listCommentsPage(repo.owner, repo.name, page, since);
      const counts = zero();
      for (const item of items) counts[await applyComment(ref, item)] += 1;
      return { counts, hasNext };
    });
    add(comments, result.counts);
    if (!result.hasNext) break;
  }

  await step("finish", async () => {
    const Repos = await getRepoModel();
    await Repos.updateOne(
      { _id: repo.id },
      { $set: { syncState: "ok", lastSyncedAt: new Date(repo.startedAt) } },
    );
    await recordSyncEvent({
      kind: "import",
      direction: "in",
      status: "ok",
      repoId: repo.id,
      subject: repo.fullName,
      actor,
      message: `${since ? "Changes" : "Full import"}: ${issues.created} new and ${issues.updated} updated issues, ${comments.created + comments.updated} comments`,
    });
  });
  log.info({ event: "repo_imported", repo: repo.fullName, issues, comments, incremental: Boolean(since) }, "repo imported");
  return { issues, comments };
}

/** Called when an import has failed for good (after retries). */
export async function markImportFailed(repoId: string, error: unknown, actor = "system"): Promise<void> {
  if (!isValidObjectId(repoId)) return;
  const Repos = await getRepoModel();
  const repo = await Repos.findByIdAndUpdate(repoId, { $set: { syncState: "failed" } }, { returnDocument: "after", lean: true });
  await recordSyncEvent({
    kind: "import",
    direction: "in",
    status: "failed",
    repoId,
    subject: repo?.fullName ?? null,
    actor,
    message: "Import failed",
    error,
  });
}

function add(total: Counts, part: Counts): void {
  for (const key of Object.keys(total) as ApplyResult[]) total[key] += part[key];
}
