"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/server/auth/current-user";
import { AppError } from "@/server/http/errors";
import { logger } from "@/server/log/logger";
import { setRole } from "@/server/people/people.service";

export type RoleFormState = { error?: string; saved?: boolean };

export async function changeRoleAction(_previous: RoleFormState, formData: FormData): Promise<RoleFormState> {
  // Re-check who is asking: never trust the form.
  const actor = await requireUser();
  try {
    await setRole(actor, String(formData.get("personId") ?? ""), formData.get("role"));
    refresh();
    return { saved: true };
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    logger.error({ event: "role_change_failed", actor_id: actor.id, err: error }, "role change failed");
    return { error: "Something went wrong. Please try again." };
  }
}
