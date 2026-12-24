"use server";

import { refresh, revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth/current-user";
import { getFileStorage } from "@/server/docs/storage";
import { getGitHubConnection } from "@/server/github/gateway";
import { runAction, type ActionState } from "@/server/http/action-state";
import { loadDemoWorkspace, removeDemoWorkspace } from "@/server/workspace/demo";

export async function loadDemoWorkspaceAction(): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("demo_load", async () => {
    const result = await loadDemoWorkspace(actor, getGitHubConnection(), getFileStorage());
    revalidatePath("/(workspace)", "layout");
    refresh();
    return `Loaded ${result.projects} demo projects with ${result.issues} issues.`;
  });
}

export async function removeDemoWorkspaceAction(): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("demo_remove", async () => {
    const result = await removeDemoWorkspace(actor, getGitHubConnection());
    revalidatePath("/(workspace)", "layout");
    refresh();
    return `Removed ${result.projects} demo projects and the demo GitHub data.`;
  });
}
