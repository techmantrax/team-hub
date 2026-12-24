"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { runAction, type ActionState } from "@/server/http/action-state";
import { AppError } from "@/server/http/errors";
import { EVENTS } from "@/server/jobs/client";
import { dispatch } from "@/server/jobs/dispatch";
import { getRepoModel } from "@/server/projects/project.model";
import { ensureStatusLabels, toRepo } from "@/server/projects/projects.service";

async function requireAdmin() {
  const actor = await requireUser();
  if (actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can do this.");
  return actor;
}

export async function retryDeliveryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction("delivery_retry", async () => {
    await requireAdmin();
    await dispatch({
      name: EVENTS.githubWebhook,
      data: { deliveryId: String(formData.get("deliveryId") ?? "") },
    });
    refresh();
    return "Retry queued.";
  });
}

export async function retryLabelsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction("labels_retry", async () => {
    const actor = await requireAdmin();
    const connection = getGitHubConnection();
    if (!connection.connected) throw new AppError(503, "GITHUB_NOT_CONNECTED", "GitHub is not connected yet.");
    const Repos = await getRepoModel();
    const doc = await Repos.findById(String(formData.get("repoId") ?? "")).lean();
    if (!doc) throw new AppError(404, "NOT_FOUND", "Repo not found.");
    const ok = await ensureStatusLabels(toRepo(doc as Parameters<typeof toRepo>[0]), connection.gateway, actor.id);
    refresh();
    return ok ? "Labels ready." : "Still failing. See the log below.";
  });
}
