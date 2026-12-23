import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { DocumentUpload } from "@/components/document-upload";
import { PageShell } from "@/components/page-shell";
import { Loading, inputClass } from "@/components/ui";
import { trashDocumentAction, updateDocumentAction } from "@/app/projects/doc-actions";
import { formatBytes, formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { getDocument } from "@/server/docs/documents.service";
import { ALLOWED_TYPES, canPreviewInline } from "@/server/docs/file-rules";
import { getFileStorage } from "@/server/docs/storage";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";

export default function DocumentPage({ params }: PageProps<"/projects/[slug]/docs/[documentId]">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <DocumentView params={params} />
      </Suspense>
    </PageShell>
  );
}

async function DocumentView({ params }: Pick<PageProps<"/projects/[slug]/docs/[documentId]">, "params">) {
  const actor = await requireUser();
  const { slug, documentId } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const doc = await loadOr404(() => getDocument(actor, project.id, documentId));
  const trashed = Boolean(doc.deletedAt);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href={`/projects/${project.slug}/docs`} className="text-sm text-zinc-500 hover:text-zinc-900">
          ← {project.name} documents
        </Link>
        <h1 className="text-xl font-semibold">
          {doc.title}
          {trashed ? <span className="ml-2 text-sm font-normal text-zinc-500">(in trash)</span> : null}
        </h1>
        {doc.description ? <p className="text-sm text-zinc-600">{doc.description}</p> : null}
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Timeline</h2>
        <ol className="space-y-4">
          {doc.versions.map((v, index) => (
            <li key={v.id} className="grid grid-cols-[4rem_1fr] gap-3 text-sm">
              <div className="font-semibold">
                v{v.version}
                {index === 0 ? <div className="text-xs font-normal text-zinc-500">current</div> : null}
              </div>
              <div className="space-y-1">
                <div className="text-zinc-600">
                  {formatDateTime(v.uploadedAt)} · {v.uploadedByLogin} · {v.fileName} · {ALLOWED_TYPES[v.contentType] ?? v.contentType} ·{" "}
                  {formatBytes(v.size)}
                </div>
                {v.note ? <div className="text-zinc-900">{v.note}</div> : null}
                <div className="flex gap-3">
                  <a href={`/api/docs/versions/${v.id}`} className="underline">
                    Download
                  </a>
                  {canPreviewInline(v.contentType) ? (
                    <a href={`/api/docs/versions/${v.id}?inline=1`} target="_blank" rel="noreferrer" className="underline">
                      Open
                    </a>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {!trashed ? (
        <section className="max-w-lg space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Re-upload</h2>
          <DocumentUpload projectId={project.id} slug={project.slug} storageKind={getFileStorage().kind} documentId={doc.id} />
        </section>
      ) : null}

      {!trashed ? (
        <section className="max-w-lg space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Details</h2>
          <ActionForm action={updateDocumentAction} submitLabel="Save">
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="documentId" value={doc.id} />
            <input name="title" defaultValue={doc.title} required maxLength={150} aria-label="Title" className={inputClass} />
            <input name="description" defaultValue={doc.description} maxLength={500} aria-label="Description" className={inputClass} />
          </ActionForm>
        </section>
      ) : null}

      {actor.role === "admin" ? (
        <ActionForm
          action={trashDocumentAction}
          submitLabel={trashed ? "Restore document" : "Move to trash"}
          pendingLabel="…"
          confirm={trashed ? undefined : `Move "${doc.title}" to the trash? Admins can restore it.`}
        >
          <input type="hidden" name="projectId" value={project.id} />
          <input type="hidden" name="documentId" value={doc.id} />
          <input type="hidden" name="deleted" value={trashed ? "false" : "true"} />
        </ActionForm>
      ) : null}
    </div>
  );
}
