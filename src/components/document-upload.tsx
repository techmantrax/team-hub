"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { recordUploadAction } from "@/actions/documents";
import { FormMessage, inputClass, labelClass, primaryButtonClass } from "@/components/common";
import { ALLOWED_TYPES, MAX_FILE_BYTES, isAllowedType, storagePathFor } from "@/server/docs/file-rules";

type Props = {
  projectId: string;
  slug: string;
  storageKind: "vercel-blob" | "local";
  /** Set to add a version to this document; empty to create a new document. */
  documentId?: string;
};

const ACCEPT = Object.keys(ALLOWED_TYPES).join(",");

/**
 * Uploads in two steps: the file goes to storage (Vercel Blob directly from the browser,
 * or our local route in dev), then the server records it as a version after checking it again.
 */
export function DocumentUpload({ projectId, slug, storageKind, documentId }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) return setMessage({ error: "Choose a file." });
    if (!isAllowedType(file.type))
      return setMessage({ error: "This file type is not allowed. Use PDF, Office, text, CSV, images or zip." });
    if (file.size > MAX_FILE_BYTES) return setMessage({ error: "Files can be at most 50 MB." });

    setBusy(true);
    setMessage({});
    const pathname = storagePathFor(projectId, crypto.randomUUID(), file.name);
    try {
      if (storageKind === "vercel-blob") {
        await upload(pathname, file, {
          access: "private",
          handleUploadUrl: "/api/docs/upload",
          clientPayload: JSON.stringify({ projectId }),
          contentType: file.type,
          multipart: file.size > 10 * 1024 * 1024,
          onUploadProgress: ({ percentage }) => setProgress(Math.round(percentage)),
        });
      } else {
        const body = new FormData();
        body.set("projectId", projectId);
        body.set("pathname", pathname);
        body.set("file", file);
        const response = await fetch("/api/docs/upload-local", { method: "POST", body });
        if (!response.ok) {
          const problem = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(problem?.error?.message ?? "Upload failed.");
        }
      }

      const result = await recordUploadAction({
        projectId,
        documentId,
        title: String(data.get("title") ?? ""),
        description: String(data.get("description") ?? ""),
        note: String(data.get("note") ?? ""),
        storagePath: pathname,
        fileName: file.name,
      });
      if (result.error) {
        setMessage({ error: result.error });
      } else {
        form.reset();
        setMessage({ success: result.success });
        if (!documentId && result.documentId) router.push(`/projects/${slug}/docs/${result.documentId}`);
        else router.refresh();
      }
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Upload failed." });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {!documentId ? (
        <>
          <label className="block space-y-1.5">
            <span className={labelClass}>Title</span>
            <input name="title" required maxLength={150} className={inputClass} />
          </label>
          <label className="block space-y-1.5">
            <span className={labelClass}>Description</span>
            <input name="description" maxLength={500} className={inputClass} />
          </label>
        </>
      ) : null}
      <label className="block space-y-1.5">
        <span className={labelClass}>File</span>
        <input
          name="file"
          type="file"
          required
          accept={ACCEPT}
          className="block w-full text-[13px] text-muted-foreground file:mr-3 file:h-8 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:text-[13px] file:font-medium file:text-foreground hover:file:bg-accent"
        />
        <span className="text-xs text-muted-foreground">
          PDF, Word, Excel, PowerPoint, text, CSV, images or zip. Up to 50 MB.
        </span>
      </label>
      <label className="block space-y-1.5">
        <span className={labelClass}>{documentId ? "What changed" : "Note"}</span>
        <input
          name="note"
          maxLength={500}
          className={inputClass}
          placeholder={documentId ? "e.g. Updated budget figures" : "Optional"}
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy
            ? progress !== null
              ? `Uploading ${progress}%`
              : "Uploading…"
            : documentId
              ? "Upload new version"
              : "Upload document"}
        </button>
        <FormMessage error={message.error} success={message.success} />
      </div>
    </form>
  );
}
