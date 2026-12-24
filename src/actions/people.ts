"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { runAction, type ActionState } from "@/server/http/action-state";
import { AppError } from "@/server/http/errors";
import { syncPeopleFromGitHub } from "@/server/people/people-sync";
import { setRole } from "@/server/people/people.service";

export async function changeRoleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // Re-check who is asking: never trust the form.
  const actor = await requireUser();
  return runAction("role_change", async () => {
    await setRole(actor, String(formData.get("personId") ?? ""), formData.get("role"));
    refresh();
    return "Saved.";
  });
}

export async function syncPeopleAction(): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("people_sync", async () => {
    if (actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can sync people.");
    const connection = getGitHubConnection();
    if (!connection.connected) throw new AppError(503, "GITHUB_NOT_CONNECTED", "GitHub is not connected yet.");
    const result = await syncPeopleFromGitHub(connection.gateway, {
      actor: actor.id,
    });
    refresh();
    return `Synced: ${result.added} new, ${result.updated} changed, ${result.deactivated} deactivated, ${result.teams} teams.`;
  });
}
