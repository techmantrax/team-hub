"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { runAction, type ActionState } from "@/server/http/action-state";
import { AppError } from "@/server/http/errors";
import { EVENTS } from "@/server/jobs/client";
import { dispatch } from "@/server/jobs/dispatch";
import { createProject, linkRepo, setProjectArchived, unlinkRepo, updateProject } from "@/server/projects/projects.service";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

export async function createProjectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  let slug = "";
  const state = await runAction("project_create", async () => {
    const project = await createProject(actor, {
      name: text(formData, "name"),
      description: text(formData, "description"),
    });
    slug = project.slug;
  });
  if (slug) redirect(`/projects/${slug}`);
  return state;
}

export async function updateProjectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("project_update", async () => {
    await updateProject(actor, text(formData, "projectId"), {
      name: text(formData, "name"),
      description: text(formData, "description"),
    });
    refresh();
    return "Saved.";
  });
}

export async function archiveProjectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("project_archive", async () => {
    await setProjectArchived(actor, text(formData, "projectId"), text(formData, "archived") === "true");
    refresh();
  });
}

export async function linkRepoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("repo_link", async () => {
    const connection = getGitHubConnection();
    if (!connection.connected) throw new AppError(503, "GITHUB_NOT_CONNECTED", "GitHub is not connected yet.");
    const repoGithubId = Number(text(formData, "repoGithubId"));
    if (!Number.isInteger(repoGithubId) || repoGithubId <= 0) {
      throw new AppError(400, "INVALID_INPUT", "Choose a repo.", "repoGithubId");
    }
    const repo = await linkRepo(actor, text(formData, "projectId"), repoGithubId, connection.gateway);
    // First import: all issues and comments. Runs in the background when Inngest is configured.
    await dispatch({
      name: EVENTS.repoImport,
      data: {
        repoId: repo.id,
        since: repo.lastSyncedAt?.toISOString() ?? null,
        actor: actor.id,
      },
    });
    refresh();
    return repo.labelsReady
      ? `Linked ${repo.fullName}. Importing its issues…`
      : `Linked ${repo.fullName}, but the status labels could not be created. See Sync.`;
  });
}

export async function unlinkRepoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("repo_unlink", async () => {
    await unlinkRepo(actor, text(formData, "projectId"), text(formData, "repoId"));
    refresh();
  });
}

export async function resyncRepoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("repo_resync", async () => {
    if (actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can re-sync repos.");
    const full = text(formData, "full") === "true";
    const repoId = text(formData, "repoId");
    const since = full ? null : text(formData, "since") || null;
    await dispatch({
      name: EVENTS.repoImport,
      data: { repoId, since, actor: actor.id },
    });
    refresh();
    return full ? "Full re-import started." : "Sync started.";
  });
}
