import { Download, Eye } from "lucide-react";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { DocumentUpload } from "@/components/document-upload";
import { PageShell } from "@/components/page-shell";
import { Loading, PageHeader, SectionHeader, inputClass, labelClass, smallButtonClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { trashDocumentAction, updateDocumentAction } from "@/actions/documents";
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
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {doc.title}
            {trashed ? <Badge variant="outline">In trash</Badge> : null}
          </span>
        }
        description={doc.description || undefined}
        meta={
          <>
            <span>{project.name}</span>
            <span>
              {doc.versionCount} version{doc.versionCount === 1 ? "" : "s"}
            </span>
          </>
        }
      />

      <section className="space-y-3">
        <SectionHeader title="Timeline" description="Newest first. Versions are never changed once uploaded." />
        <ol className="divide-y rounded-lg border">
          {doc.versions.map((v, index) => (
            <li key={v.id} className="flex flex-wrap items-start gap-4 px-4 py-3">
              <div className="w-14 shrink-0 pt-0.5">
                <span className="font-mono text-[13px] font-semibold">v{v.version}</span>
                {index === 0 ? <div className="text-[11px] text-muted-foreground">current</div> : null}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                {v.note ? <p className="text-sm">{v.note}</p> : <p className="text-sm text-muted-foreground">No note</p>}
                <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  <span>{formatDateTime(v.uploadedAt)}</span>
                  <span className="text-foreground">{v.uploadedByLogin}</span>
                  <span className="font-mono">{v.fileName}</span>
                  <span>{ALLOWED_TYPES[v.contentType] ?? v.contentType}</span>
                  <span className="tabular-nums">{formatBytes(v.size)}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {canPreviewInline(v.contentType) ? (
                  <a href={`/api/docs/versions/${v.id}?inline=1`} target="_blank" rel="noreferrer" className={smallButtonClass}>
                    <Eye />
                    Open
                  </a>
                ) : null}
                <a href={`/api/docs/versions/${v.id}`} className={smallButtonClass}>
                  <Download />
                  Download
                </a>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {!trashed ? (
        <section className="max-w-xl space-y-3">
          <SectionHeader title="Upload a new version" />
          <DocumentUpload projectId={project.id} slug={project.slug} storageKind={getFileStorage().kind} documentId={doc.id} />
        </section>
      ) : null}

      {!trashed ? (
        <section className="max-w-xl space-y-3">
          <SectionHeader title="Details" />
          <ActionForm action={updateDocumentAction} submitLabel="Save" className="space-y-4">
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="documentId" value={doc.id} />
            <label className="block space-y-1.5">
              <span className={labelClass}>Title</span>
              <input name="title" defaultValue={doc.title} required maxLength={150} className={inputClass} />
            </label>
            <label className="block space-y-1.5">
              <span className={labelClass}>Description</span>
              <input name="description" defaultValue={doc.description} maxLength={500} className={inputClass} />
            </label>
          </ActionForm>
        </section>
      ) : null}

      {actor.role === "admin" ? (
        <section className="max-w-xl space-y-3">
          <SectionHeader
            title={trashed ? "Restore document" : "Move to trash"}
            description={
              trashed
                ? "Puts it back in the documents list with every version."
                : "Admins can restore it, with every version, from the trash."
            }
          />
          <ActionForm
            action={trashDocumentAction}
            submitLabel={trashed ? "Restore document" : "Move to trash"}
            pendingLabel="Saving…"
            destructive={!trashed}
            confirmTitle={`Move "${doc.title}" to the trash?`}
            confirm={trashed ? undefined : "Admins can restore it, with every version."}
          >
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="documentId" value={doc.id} />
            <input type="hidden" name="deleted" value={trashed ? "false" : "true"} />
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
