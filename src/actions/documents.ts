"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/server/auth/current-user";
import { recordUpload, setDocumentDeleted, updateDocumentDetails } from "@/server/docs/documents.service";
import { getFileStorage } from "@/server/docs/storage";
import { runAction, type ActionState } from "@/server/http/action-state";

export type RecordUploadInput = {
  projectId: string;
  documentId?: string;
  title?: string;
  description?: string;
  note?: string;
  storagePath: string;
  fileName: string;
};

/** Called by the browser after the file has landed in storage. */
export async function recordUploadAction(
  input: RecordUploadInput,
): Promise<ActionState & { documentId?: string; version?: number }> {
  const actor = await requireUser();
  let saved: { documentId: string; version: number } | undefined;
  const state = await runAction("document_upload", async () => {
    saved = await recordUpload(actor, getFileStorage(), input.projectId, input);
    refresh();
    return `Saved as version ${saved.version}.`;
  });
  return { ...state, ...saved };
}

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

export async function updateDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("document_update", async () => {
    await updateDocumentDetails(actor, text(formData, "projectId"), text(formData, "documentId"), {
      title: text(formData, "title"),
      description: text(formData, "description"),
    });
    refresh();
    return "Saved.";
  });
}

export async function trashDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("document_trash", async () => {
    const deleted = text(formData, "deleted") === "true";
    await setDocumentDeleted(actor, text(formData, "projectId"), text(formData, "documentId"), deleted);
    refresh();
    return deleted ? "Moved to trash." : "Restored.";
  });
}
