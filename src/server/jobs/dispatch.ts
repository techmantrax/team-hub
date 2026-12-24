import { getEnv } from "@/server/config/env";
import { getGitHubConnection } from "@/server/github/gateway";
import { EVENTS, inngest, type JobEvent } from "@/server/jobs/client";
import { logger } from "@/server/log/logger";
import { importRepo, markImportFailed } from "@/server/sync/import";
import { processDelivery } from "@/server/sync/webhooks";

/**
 * "inngest" when Inngest is configured (cloud keys, or INNGEST_DEV for the local dev server).
 * Otherwise jobs run inline in the request. That's fine for local work, but not for production.
 */
export function jobsMode(): "inngest" | "inline" {
  const env = getEnv();
  return env.INNGEST_EVENT_KEY || env.INNGEST_DEV ? "inngest" : "inline";
}

export async function dispatch(event: JobEvent): Promise<void> {
  if (jobsMode() === "inngest") {
    await inngest.send(event);
    return;
  }
  const env = getEnv();
  if (env.VERCEL_ENV === "production") {
    logger.error({ event: "jobs_inline_in_production", job: event.name }, "Inngest is not configured in production");
  }
  await runInlineJob(event);
}

async function runInlineJob(event: JobEvent): Promise<void> {
  if (event.name === EVENTS.githubWebhook) {
    await processDelivery(event.data.deliveryId).catch(() => undefined);
    return;
  }
  const connection = getGitHubConnection();
  if (!connection.connected) {
    await markImportFailed(event.data.repoId, new Error("GitHub is not connected"), event.data.actor);
    return;
  }
  try {
    await importRepo(event.data.repoId, connection.gateway, { since: event.data.since, actor: event.data.actor });
  } catch (error) {
    await markImportFailed(event.data.repoId, error, event.data.actor);
  }
}
