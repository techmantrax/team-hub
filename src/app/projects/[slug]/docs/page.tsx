import Link from "next/link";
import { Suspense } from "react";
import { DocumentUpload } from "@/components/document-upload";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import { EmptyState, Loading } from "@/components/ui";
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

  return (
    <div className="space-y-8">
      <ProjectNav project={project} active="docs" />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">{trash ? "Trash" : "Documents"}</h2>
          {actor.role === "admin" ? (
            <Link href={`/projects/${project.slug}/docs${trash ? "" : "?trash=1"}`} className="text-sm text-zinc-600 underline">
              {trash ? "Back to documents" : "Trash"}
            </Link>
          ) : null}
        </div>
        {documents.length === 0 ? (
          <EmptyState>{trash ? "The trash is empty." : "No documents yet. Upload the first one below."}</EmptyState>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="py-2 font-medium">Document</th>
                <th className="py-2 font-medium">Version</th>
                <th className="py-2 font-medium">Last upload</th>
                <th className="py-2 text-right font-medium">Size</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr key={doc.id} className="border-b border-zinc-100 align-top">
                  <td className="py-3">
                    <Link href={`/projects/${project.slug}/docs/${doc.id}`} className="font-medium hover:underline">
                      {doc.title}
                    </Link>
                    {doc.description ? <div className="text-zinc-500">{doc.description}</div> : null}
                  </td>
                  <td className="py-3">v{doc.versionCount}</td>
                  <td className="py-3 text-zinc-600">
                    {doc.current ? `${formatDateTime(doc.current.uploadedAt)} by ${doc.current.uploadedByLogin}` : "—"}
                  </td>
                  <td className="py-3 text-right tabular-nums text-zinc-600">{doc.current ? formatBytes(doc.current.size) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {!trash ? (
        <section className="max-w-lg space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Upload a document</h2>
          <DocumentUpload projectId={project.id} slug={project.slug} storageKind={getFileStorage().kind} />
        </section>
      ) : null}
    </div>
  );
}
