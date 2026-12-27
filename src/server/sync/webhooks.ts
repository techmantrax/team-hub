import { verify } from "@octokit/webhooks-methods";
import { activityFromWebhook, type WebhookActivityPayload } from "@/server/activity/from-webhook";
import { Schema, type InferSchemaType } from "mongoose";
import { modelGetter } from "@/server/db/model";
import { getGitHubConnection, type GhComment, type GhIssue, type GitHubGateway } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { applyComment, applyIssue, deleteComment, deleteIssue, removeLabel, renameLabel } from "@/server/issues/apply";
import { getIssueModel } from "@/server/issues/issue.model";
import { logger, type Logger } from "@/server/log/logger";
import { getRepoModel } from "@/server/projects/project.model";
import { applyPull } from "@/server/pulls/apply";
import { getPullModel } from "@/server/pulls/pull.model";
import { recordSyncEvent } from "@/server/sync/sync-log";

/**
 * Every delivery GitHub sends is stored first (unique delivery id → duplicates are
 * dropped), then processed by a background job. Stored deliveries expire after 30 days.
 */
const deliverySchema = new Schema(
  {
    deliveryId: { type: String, required: true, unique: true },
    event: { type: String, required: true },
    action: { type: String, default: null },
    repoGithubId: { type: Number, default: null },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ["queued", "ok", "ignored", "failed"], default: "queued" },
    error: { type: String, default: null },
    attempts: { type: Number, default: 0 },
    receivedAt: { type: Date, default: Date.now },
    processedAt: { type: Date, default: null },
  },
  { collection: "webhook_deliveries", minimize: false },
);
deliverySchema.index({ receivedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });
deliverySchema.index({ status: 1, receivedAt: -1 });

export type DeliveryDoc = InferSchemaType<typeof deliverySchema>;
export const getDeliveryModel = modelGetter<DeliveryDoc>("WebhookDelivery", deliverySchema as Schema<DeliveryDoc>);

export type ReceiveResult =
  | { outcome: "accepted"; deliveryId: string }
  | { outcome: "duplicate"; deliveryId: string; needsProcessing: boolean }
  | { outcome: "rejected"; status: 400 | 401; code: string; message: string };

export async function receiveWebhook(input: {
  deliveryId: string | null;
  event: string | null;
  signature: string | null;
  rawBody: string;
  secret: string;
}): Promise<ReceiveResult> {
  if (!input.signature || !(await verify(input.secret, input.rawBody, input.signature).catch(() => false))) {
    return { outcome: "rejected", status: 401, code: "BAD_SIGNATURE", message: "Signature does not match." };
  }
  if (!input.deliveryId || !input.event) {
    return { outcome: "rejected", status: 400, code: "MISSING_HEADERS", message: "Missing GitHub delivery headers." };
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    return { outcome: "rejected", status: 400, code: "BAD_JSON", message: "Body is not JSON." };
  }

  const Deliveries = await getDeliveryModel();
  try {
    await Deliveries.create({
      deliveryId: input.deliveryId,
      event: input.event,
      action: typeof payload.action === "string" ? payload.action : null,
      repoGithubId: (payload.repository as { id?: number } | undefined)?.id ?? null,
      payload,
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000) {
      // A redelivery: run it again only if the first attempt never finished.
      const existing = await Deliveries.findOne({ deliveryId: input.deliveryId }, { status: 1 }).lean();
      const needsProcessing = existing?.status === "queued" || existing?.status === "failed";
      return { outcome: "duplicate", deliveryId: input.deliveryId, needsProcessing };
    }
    throw error;
  }
  return { outcome: "accepted", deliveryId: input.deliveryId };
}

type Payload = {
  action?: string;
  repository?: { id: number; name: string; full_name: string; html_url: string; owner: { login: string } };
  issue?: GhIssue;
  comment?: GhComment;
  label?: { name: string; color: string };
  changes?: { name?: { from: string }; new_issue?: GhIssue; new_repository?: { id: number } };
  repositories_removed?: Array<{ id: number; full_name: string }>;
  pull_request?: { number: number };
  check_suite?: { head_sha: string; pull_requests?: Array<{ number: number }> };
  check_run?: { head_sha: string; pull_requests?: Array<{ number: number }> };
  sha?: string;
};

/** Where pull request events re-read the PR. Tests pass a fake. */
export type GatewayResolver = () => GitHubGateway | null;

const defaultGateway: GatewayResolver = () => {
  const connection = getGitHubConnection();
  return connection.connected ? connection.gateway : null;
};

/** Handles one stored delivery. Safe to run twice. Throws on failure so the job retries. */
export async function processDelivery(
  deliveryId: string,
  log: Logger = logger,
  resolveGateway: GatewayResolver = defaultGateway,
): Promise<"ok" | "ignored" | "already_done"> {
  const Deliveries = await getDeliveryModel();
  const delivery = await Deliveries.findOne({ deliveryId }).lean();
  if (!delivery) {
    log.warn({ event: "webhook_missing", delivery_id: deliveryId }, "webhook delivery not found");
    return "ignored";
  }
  if (delivery.status === "ok" || delivery.status === "ignored") return "already_done";

  try {
    const outcome = await handle(delivery.event, delivery.payload as Payload, resolveGateway);
    await Deliveries.updateOne(
      { deliveryId },
      { $set: { status: outcome, processedAt: new Date(), error: null }, $inc: { attempts: 1 } },
    );
    return outcome;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await Deliveries.updateOne({ deliveryId }, { $set: { status: "failed", error: message.slice(0, 500) }, $inc: { attempts: 1 } });
    await recordSyncEvent({
      kind: "webhook",
      direction: "in",
      status: "failed",
      subject: `${delivery.event}${delivery.action ? `.${delivery.action}` : ""}`,
      message: `Webhook ${deliveryId} failed`,
      error,
      attempts: (delivery.attempts ?? 0) + 1,
    });
    log.error({ event: "webhook_failed", delivery_id: deliveryId, err: error }, "webhook processing failed");
    throw error;
  }
}

async function linkedRepo(githubId: number | undefined) {
  if (!githubId) return null;
  const Repos = await getRepoModel();
  const repo = await Repos.findOne({ githubId }).lean();
  if (!repo || !repo.projectId) return null;
  return repo;
}

async function touchRepo(repoId: unknown): Promise<void> {
  const Repos = await getRepoModel();
  await Repos.updateOne({ _id: repoId }, { $set: { lastWebhookAt: new Date() } });
}

type LinkedRepo = NonNullable<Awaited<ReturnType<typeof linkedRepo>>>;

function requireGateway(resolveGateway: GatewayResolver): GitHubGateway {
  const gh = resolveGateway();
  // Retried by the job runner; it only happens if the app's settings were removed after the webhook arrived.
  if (!gh) throw new AppError(503, "GITHUB_NOT_CONNECTED", "GitHub is not connected, so the pull request can't be read.");
  return gh;
}

/** Re-reads PRs from GitHub (PR events carry no CI or linked issues) and applies them. */
async function refreshPulls(repo: LinkedRepo, numbers: number[], gh: GitHubGateway): Promise<number> {
  const ref = { id: repo._id, projectId: repo.projectId, fullName: repo.fullName };
  let applied = 0;
  for (const number of [...new Set(numbers)]) {
    const pull = await gh.getPull(repo.owner, repo.name, number);
    if (pull) {
      await applyPull(ref, pull);
      applied += 1;
    }
  }
  return applied;
}

/** A check or status finished for a commit: refresh every PR whose head is that commit. */
async function refreshPullsForCommit(repo: LinkedRepo, sha: string | undefined, numbers: number[], gh: GitHubGateway) {
  const Pulls = await getPullModel();
  const known = sha ? await Pulls.find({ repoId: repo._id, headSha: sha }, { number: 1 }).lean() : [];
  return refreshPulls(repo, [...numbers, ...known.map((p) => p.number)], gh);
}

async function handle(event: string, payload: Payload, resolveGateway: GatewayResolver): Promise<"ok" | "ignored"> {
  switch (event) {
    case "issues": {
      const repo = await linkedRepo(payload.repository?.id);
      if (!repo || !payload.issue) return "ignored";
      const ref = { id: repo._id, projectId: repo.projectId };
      if (payload.action === "deleted") {
        await deleteIssue(payload.issue.id);
      } else if (payload.action === "transferred") {
        await deleteIssue(payload.issue.id);
        const target = await linkedRepo(payload.changes?.new_repository?.id);
        if (target && payload.changes?.new_issue) {
          await applyIssue({ id: target._id, projectId: target.projectId }, payload.changes.new_issue);
        }
      } else {
        await applyIssue(ref, payload.issue);
        await activityFromWebhook(event, payload as WebhookActivityPayload, repo);
      }
      await touchRepo(repo._id);
      return "ok";
    }

    case "issue_comment": {
      const repo = await linkedRepo(payload.repository?.id);
      if (!repo || !payload.comment || !payload.issue || payload.issue.pull_request) return "ignored";
      const ref = { id: repo._id, projectId: repo.projectId };
      if (payload.action === "deleted") await deleteComment(payload.comment.id);
      else await applyComment(ref, payload.comment);
      await applyIssue(ref, payload.issue);
      await activityFromWebhook(event, payload as WebhookActivityPayload, repo);
      await touchRepo(repo._id);
      return "ok";
    }

    case "label": {
      const repo = await linkedRepo(payload.repository?.id);
      if (!repo || !payload.label) return "ignored";
      if (payload.action === "edited") {
        await renameLabel(repo._id, payload.changes?.name?.from ?? payload.label.name, payload.label);
      } else if (payload.action === "deleted") {
        await removeLabel(repo._id, payload.label.name);
      } else {
        return "ignored";
      }
      return "ok";
    }

    case "repository": {
      const Repos = await getRepoModel();
      const gh = payload.repository;
      if (!gh) return "ignored";
      const repo = await Repos.findOne({ githubId: gh.id }).lean();
      if (!repo) return "ignored";
      if (payload.action === "renamed" || payload.action === "transferred") {
        await Repos.updateOne(
          { _id: repo._id },
          { $set: { name: gh.name, fullName: gh.full_name, owner: gh.owner.login, htmlUrl: gh.html_url, updatedBy: "github" } },
        );
        return "ok";
      }
      if (payload.action === "deleted") {
        await Repos.updateOne({ _id: repo._id }, { $set: { projectId: null, updatedBy: "github" } });
        const Issues = await getIssueModel();
        await Issues.updateMany({ repoId: repo._id }, { $set: { projectId: null } });
        await (await getPullModel()).updateMany({ repoId: repo._id }, { $set: { projectId: null } });
        await recordSyncEvent({ kind: "webhook", direction: "in", status: "failed", repoId: repo._id, subject: repo.fullName, message: "Repo was deleted on GitHub and has been unlinked" });
        return "ok";
      }
      return "ignored";
    }

    case "pull_request":
    case "pull_request_review": {
      const repo = await linkedRepo(payload.repository?.id);
      if (!repo || !payload.pull_request) return "ignored";
      await refreshPulls(repo, [payload.pull_request.number], requireGateway(resolveGateway));
      if (event === "pull_request") await activityFromWebhook(event, payload as WebhookActivityPayload, repo);
      await touchRepo(repo._id);
      return "ok";
    }

    case "check_suite":
    case "check_run":
    case "status": {
      const repo = await linkedRepo(payload.repository?.id);
      if (!repo) return "ignored";
      const source = payload.check_suite ?? payload.check_run;
      const sha = source?.head_sha ?? payload.sha;
      const numbers = (source?.pull_requests ?? []).map((p) => p.number);
      if (!sha && numbers.length === 0) return "ignored";
      const refreshed = await refreshPullsForCommit(repo, sha, numbers, requireGateway(resolveGateway));
      await touchRepo(repo._id);
      return refreshed > 0 ? "ok" : "ignored";
    }

    case "installation_repositories": {
      if (payload.action !== "removed") return "ignored";
      for (const removed of payload.repositories_removed ?? []) {
        const repo = await linkedRepo(removed.id);
        if (repo) {
          await recordSyncEvent({
            kind: "webhook",
            direction: "in",
            status: "failed",
            repoId: repo._id,
            subject: repo.fullName,
            message: "The GitHub App lost access to this repo. Re-add it to the app installation.",
          });
        }
      }
      return "ok";
    }

    default:
      return "ignored";
  }
}
