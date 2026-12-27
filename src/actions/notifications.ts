"use server";

import { refresh } from "next/cache";
import { markNotificationsRead } from "@/server/activity/activity.service";
import { requireUser } from "@/server/auth/current-user";
import { runAction, type ActionState } from "@/server/http/action-state";

export async function markAllReadAction(): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("notifications_read_all", async () => {
    const count = await markNotificationsRead(actor, "all");
    refresh();
    return count === 0 ? "Nothing unread." : `Marked ${count} as read.`;
  });
}
