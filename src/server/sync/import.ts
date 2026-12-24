import { isValidObjectId } from "mongoose";
import type { GitHubGateway, PullState } from "@/server/github/gateway";
import { applyComment, applyIssue, issueNumberFromUrl, type ApplyResult } from "@/server/issues/apply";
import { getIssueModel } from "@/server/issues/issue.model";
import { logger, type Logger } from "@/server/log/logger";
import { getRepoModel } from "@/server/projects/project.model";
import { applyPull } from "@/server/pulls/apply";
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
 * Pulls a repo's issues, comments and pull requests from GitHub into our copy.
 * Full import when `since` is empty; otherwise only what changed since then.
 * Open pull requests are read every time, so their CI and review state stay current.
 */
export async function importRepo(
  repoId: string,
  gh: GitHubGateway,
  options: { since?: string | null; actor?: string; step?: StepRunner; log?: Logger } = {},
): Promise<{ issues: Counts; comments: Counts; pulls: Counts }> {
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
    return { issues: zero(), comments: zero(), pulls: zero() };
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
      // GitHub's comment list also has pull request conversation comments; keep only comments on our issues.
      const Issues = await getIssueModel();
      const issueNumbers = new Set<number>(await Issues.distinct("number", { repoId: repo.id }));
      const counts = zero();
      for (const item of items) {
        const number = issueNumberFromUrl(item.issue_url);
        counts[number !== null && issueNumbers.has(number) ? await applyComment(ref, item) : "skipped"] += 1;
      }
      return { counts, hasNext };
    });
    add(comments, result.counts);
    if (!result.hasNext) break;
  }

  const pulls = zero();
  const pullRef = { ...ref, fullName: repo.fullName };
  const readPulls = async (label: string, states: PullState[], stopBefore?: Date) => {
    let cursor: string | null = null;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const result: { counts: Counts; nextCursor: string | null } = await step(`${label}-page-${page}`, async () => {
        const { items, nextCursor } = await gh.listPullsPage(repo.owner, repo.name, { states, cursor });
        const counts = zero();
        let reachedOld = false;
        for (const item of items) {
          // Newest first: once a PR is older than the last sync, everything after it is too.
          if (stopBefore && new Date(item.updatedAt) < stopBefore) {
            reachedOld = true;
            break;
          }
          counts[await applyPull(pullRef, item)] += 1;
        }
        return { counts, nextCursor: reachedOld ? null : nextCursor };
      });
      add(pulls, result.counts);
      cursor = result.nextCursor;
      if (!cursor) break;
    }
  };
  await readPulls("pulls-open", ["open"]);
  await readPulls("pulls-closed", ["closed", "merged"], since);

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
      message: `${since ? "Changes" : "Full import"}: ${issues.created} new and ${issues.updated} updated issues, ${comments.created + comments.updated} comments, ${pulls.created + pulls.updated} pull requests`,
    });
  });
  log.info({ event: "repo_imported", repo: repo.fullName, issues, comments, pulls, incremental: Boolean(since) }, "repo imported");
  return { issues, comments, pulls };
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
