import { AppError } from "@/server/http/errors";
import type { Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { getDeliveryModel } from "@/server/sync/webhooks";

export type RepoHealth = {
  repoId: string;
  fullName: string;
  projectName: string;
  projectSlug: string;
  syncState: "not_started" | "importing" | "ok" | "failed";
  labelsReady: boolean;
  lastSyncedAt: Date | null;
  lastWebhookAt: Date | null;
  failuresLast7Days: number;
};

export type FailedDelivery = { deliveryId: string; event: string; action: string | null; error: string | null; attempts: number; receivedAt: Date };

function requireAdmin(actor: Person): void {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can see sync status.");
}

/** One row per linked repo: is it in sync, when did we last hear from GitHub, how many recent failures. */
export async function getRepoHealth(actor: Person): Promise<RepoHealth[]> {
  requireAdmin(actor);
  const Repos = await getRepoModel();
  const Projects = await getProjectModel();
  const SyncEvents = await getSyncEventModel();
  const repos = await Repos.find({ projectId: { $ne: null } }).sort({ fullName: 1 }).lean();
  const projects = await Projects.find({ _id: { $in: repos.map((r) => r.projectId) } }, { name: 1, slug: 1 }).lean();
  const projectById = new Map(projects.map((p) => [p._id.toString(), p]));
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const failures = await SyncEvents.aggregate<{ _id: unknown; n: number }>([
    { $match: { status: "failed", createdAt: { $gte: since }, repoId: { $in: repos.map((r) => r._id) } } },
    { $group: { _id: "$repoId", n: { $sum: 1 } } },
  ]);
  const failuresByRepo = new Map(failures.map((f) => [String(f._id), f.n]));

  return repos.map((r) => {
    const project = projectById.get(String(r.projectId));
    return {
      repoId: r._id.toString(),
      fullName: r.fullName,
      projectName: project?.name ?? "—",
      projectSlug: project?.slug ?? "",
      syncState: (r.syncState ?? "not_started") as RepoHealth["syncState"],
      labelsReady: Boolean(r.labelsReadyAt),
      lastSyncedAt: r.lastSyncedAt ?? null,
      lastWebhookAt: r.lastWebhookAt ?? null,
      failuresLast7Days: failuresByRepo.get(r._id.toString()) ?? 0,
    };
  });
}

export async function listFailedDeliveries(actor: Person, limit = 50): Promise<FailedDelivery[]> {
  requireAdmin(actor);
  const Deliveries = await getDeliveryModel();
  const docs = await Deliveries.find({ status: { $in: ["failed", "queued"] }, receivedAt: { $lte: new Date(Date.now() - 60 * 1000) } })
    .sort({ receivedAt: -1 })
    .limit(limit)
    .lean();
  return docs.map((d) => ({
    deliveryId: d.deliveryId,
    event: d.event,
    action: d.action ?? null,
    error: d.error ?? (d.status === "queued" ? "Never processed" : null),
    attempts: d.attempts ?? 0,
    receivedAt: d.receivedAt as Date,
  }));
}
