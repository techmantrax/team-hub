"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/current-user";
import { runAction, type ActionState } from "@/server/http/action-state";
import {
  acquireLock,
  breakLock,
  createPage,
  deletePage,
  releaseLock,
  restorePage,
  restoreVersion,
  savePage,
} from "@/server/wiki/wiki.service";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

export async function createPageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  let target = "";
  const state = await runAction("wiki_create", async () => {
    const pageId = await createPage(actor, text(formData, "projectId"), {
      title: text(formData, "title"),
      parentId: text(formData, "parentId") || null,
    });
    target = `/projects/${text(formData, "slug")}/wiki/${pageId}/edit`;
  });
  if (target) redirect(target);
  return state;
}

/** Called by the editor on open and every minute while it stays open. */
export async function holdLockAction(projectId: string, pageId: string): Promise<ActionState & { token?: string }> {
  const actor = await requireUser();
  let token: string | undefined;
  const state = await runAction("wiki_lock", async () => {
    token = (await acquireLock(actor, projectId, pageId)).token;
  });
  return { ...state, token };
}

export async function releaseLockAction(projectId: string, pageId: string, token: string): Promise<void> {
  const actor = await requireUser();
  await runAction("wiki_unlock", () => releaseLock(actor, projectId, pageId, token));
}

export async function savePageAction(input: {
  projectId: string;
  pageId: string;
  title: string;
  content: unknown;
  baseVersion: number;
}): Promise<ActionState & { version?: number }> {
  const actor = await requireUser();
  let version: number | undefined;
  const state = await runAction("wiki_save", async () => {
    version = (await savePage(actor, input.projectId, input.pageId, input)).version;
    return `Saved as version ${version}.`;
  });
  return { ...state, version };
}

export async function restoreVersionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  let target = "";
  const state = await runAction("wiki_restore_version", async () => {
    await restoreVersion(actor, text(formData, "projectId"), text(formData, "pageId"), Number(text(formData, "version")));
    target = `/projects/${text(formData, "slug")}/wiki/${text(formData, "pageId")}`;
  });
  if (target) redirect(target);
  return state;
}

export async function deletePageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  let target = "";
  const state = await runAction("wiki_delete", async () => {
    await deletePage(actor, text(formData, "projectId"), text(formData, "pageId"));
    target = `/projects/${text(formData, "slug")}/wiki`;
  });
  if (target) redirect(target);
  return state;
}

export async function breakLockAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("wiki_break_lock", async () => {
    await breakLock(actor, text(formData, "projectId"), text(formData, "pageId"));
    refresh();
    return "Lock cleared.";
  });
}

export async function restorePageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("wiki_restore_page", async () => {
    await restorePage(actor, text(formData, "projectId"), text(formData, "pageId"));
    refresh();
    return "Restored.";
  });
}
