import { ArrowLeft, FileText, Trash2 } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DocumentUpload } from "@/components/document-upload";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import { EmptyState, Loading, SectionHeader, ghostButtonClass } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatBytes, formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { listDocuments } from "@/server/docs/documents.service";
import { getFileStorage } from "@/server/docs/storage";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";

export default function DocumentsPage({ params, searchParams }: PageProps<"/projects/[slug]/docs">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <Documents params={params} searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Documents({ params, searchParams }: Pick<PageProps<"/projects/[slug]/docs">, "params" | "searchParams">) {
  const actor = await requireUser();
  const { slug } = await params;
  const trash = (await searchParams).trash === "1" && actor.role === "admin";
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const documents = await listDocuments(actor, project.id, { trash });

  const isAdmin = actor.role === "admin";
  return (
    <div className="space-y-8">
      <ProjectNav project={project} active="docs" />

      <section className="space-y-3">
        <SectionHeader
          title={trash ? "Trash" : "Documents"}
          description={
            trash
              ? "Documents moved to the trash. Restore one from its page."
              : "Each re-upload adds a version. Older versions stay downloadable."
          }
          actions={
            isAdmin ? (
              <Link
                href={`/projects/${project.slug}/docs${trash ? "" : "?trash=1"}`}
                className={cn(ghostButtonClass, "h-7 text-muted-foreground")}
              >
                {trash ? <ArrowLeft /> : <Trash2 />}
                {trash ? "Back to documents" : "Trash"}
              </Link>
            ) : null
          }
        />
        {documents.length === 0 ? (
          <EmptyState icon={trash ? Trash2 : FileText} title={trash ? "The trash is empty" : "No documents yet"}>
            {trash ? null : "Upload the first one below."}
          </EmptyState>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document</TableHead>
                  <TableHead className="w-20">Version</TableHead>
                  <TableHead className="w-64">Last upload</TableHead>
                  <TableHead className="w-24 text-right">Size</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell className="max-w-0">
                      <Link
                        href={`/projects/${project.slug}/docs/${doc.id}`}
                        className="inline-flex items-center gap-2 font-medium hover:underline"
                      >
                        <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate">{doc.title}</span>
                      </Link>
                      {doc.description ? (
                        <div className="truncate pl-5.5 text-xs text-muted-foreground">{doc.description}</div>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs">v{doc.versionCount}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {doc.current ? (
                        <>
                          {formatDateTime(doc.current.uploadedAt)} ·{" "}
                          <span className="text-foreground">{doc.current.uploadedByLogin}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">
                      {doc.current ? formatBytes(doc.current.size) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {!trash ? (
        <section id="upload" className="max-w-xl space-y-3">
          <SectionHeader title="Upload a document" />
          <DocumentUpload projectId={project.id} slug={project.slug} storageKind={getFileStorage().kind} />
        </section>
      ) : null}
    </div>
  );
}
