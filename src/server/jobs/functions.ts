import { getGitHubConnection } from "@/server/github/gateway";
import { EVENTS, inngest } from "@/server/jobs/client";
import { getRepoModel } from "@/server/projects/project.model";
import { importRepo, markImportFailed } from "@/server/sync/import";
import { processDelivery } from "@/server/sync/webhooks";

/** Import (full or since a date). One at a time per repo; each page is its own retried step. */
export const repoImportFn = inngest.createFunction(
  {
    id: "repo-import",
    triggers: [{ event: EVENTS.repoImport }],
    retries: 3,
    concurrency: { key: "event.data.repoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const data = event.data.event.data as { repoId: string; actor?: string };
      await markImportFailed(data.repoId, error, data.actor);
    },
  },
  async ({ event, step }) => {
    const data = event.data as { repoId: string; since?: string | null; actor?: string };
    const connection = getGitHubConnection();
    if (!connection.connected) throw new Error(`GitHub is not connected (missing ${connection.missing.join(", ")})`);
    return importRepo(data.repoId, connection.gateway, {
      since: data.since,
      actor: data.actor,
      step: (id, work) => step.run(id, work) as never,
    });
  },
);

/** One webhook delivery. Retried; processing is idempotent and newest-wins. */
export const githubWebhookFn = inngest.createFunction(
  {
    id: "github-webhook",
    triggers: [{ event: EVENTS.githubWebhook }],
    retries: 5,
  },
  async ({ event }) => {
    const data = event.data as { deliveryId: string };
    return processDelivery(data.deliveryId);
  },
);

/**
 * Nightly catch-up (02:00 IST): re-reads whatever changed on GitHub since each repo's
 * last good sync, minus an hour of overlap, to fix anything a missed webhook left behind.
 */
export const catchUpFn = inngest.createFunction(
  {
    id: "nightly-catch-up",
    triggers: [{ cron: "TZ=Asia/Kolkata 0 2 * * *" }],
  },
  async ({ step }) => {
    const repos = await step.run("list-linked-repos", async () => {
      const Repos = await getRepoModel();
      const docs = await Repos.find({ projectId: { $ne: null } }, { _id: 1, lastSyncedAt: 1 }).lean();
      return docs.map((d) => ({
        repoId: d._id.toString(),
        since: d.lastSyncedAt ? new Date(d.lastSyncedAt.getTime() - 60 * 60 * 1000).toISOString() : null,
      }));
    });
    if (repos.length > 0) {
      await step.sendEvent(
        "queue-imports",
        repos.map((r) => ({ name: EVENTS.repoImport, data: { repoId: r.repoId, since: r.since, actor: "catch-up" } })),
      );
    }
    return { queued: repos.length };
  },
);

export const functions = [repoImportFn, githubWebhookFn, catchUpFn];
