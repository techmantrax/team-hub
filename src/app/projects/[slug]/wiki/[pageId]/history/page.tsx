import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { Loading } from "@/components/ui";
import { WikiLayout } from "@/components/wiki-layout";
import { WikiViewer } from "@/components/wiki-viewer";
import { restoreVersionAction } from "@/app/projects/wiki-actions";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { getPage, getTree, getVersion, listVersions } from "@/server/wiki/wiki.service";

export default function WikiHistoryPage({ params, searchParams }: PageProps<"/projects/[slug]/wiki/[pageId]/history">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <History params={params} searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function History({ params, searchParams }: Pick<PageProps<"/projects/[slug]/wiki/[pageId]/history">, "params" | "searchParams">) {
  const actor = await requireUser();
  const { slug, pageId } = await params;
  const wanted = Number((await searchParams).v);
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [page, tree, versions] = await Promise.all([
    loadOr404(() => getPage(actor, project.id, pageId)),
    getTree(actor, project.id),
    listVersions(actor, project.id, pageId),
  ]);
  const selected = Number.isInteger(wanted) && wanted > 0 ? await loadOr404(() => getVersion(actor, project.id, pageId, wanted)) : null;
  const base = `/projects/${project.slug}/wiki/${page.id}`;

  return (
    <WikiLayout project={project} tree={tree} actor={actor} activeId={page.id}>
      <div className="space-y-6">
        <div>
          <Link href={base} className="text-sm text-zinc-500 hover:text-zinc-900">
            ← {page.title}
          </Link>
          <h1 className="text-xl font-semibold">History</h1>
        </div>
        <ol className="divide-y divide-zinc-200 border-y border-zinc-200 text-sm">
          {versions.map((v) => (
            <li key={v.version} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div>
                <span className="font-medium">Version {v.version}</span>
                {v.version === page.currentVersion ? <span className="text-zinc-500"> (current)</span> : null}
                <span className="text-zinc-600">
                  {" "}
                  · {formatDateTime(v.savedAt)} · {v.savedByLogin}
                  {v.note ? ` · ${v.note}` : ""}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Link href={`${base}/history?v=${v.version}`} className="underline">
                  View
                </Link>
                {v.version !== page.currentVersion ? (
                  <ActionForm
                    action={restoreVersionAction}
                    submitLabel="Restore"
                    pendingLabel="…"
                    className="flex items-center gap-2"
                    confirm={`Make version ${v.version} the current page? Nothing is lost: this adds a new version.`}
                  >
                    <input type="hidden" name="projectId" value={project.id} />
                    <input type="hidden" name="pageId" value={page.id} />
                    <input type="hidden" name="slug" value={project.slug} />
                    <input type="hidden" name="version" value={v.version} />
                  </ActionForm>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        {selected ? (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
              Version {selected.version}: {selected.title}
            </h2>
            <WikiViewer key={selected.version} content={selected.content} />
          </section>
        ) : null}
      </div>
    </WikiLayout>
  );
}
