import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { Loading, PageHeader, smallButtonClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { WikiLayout } from "@/components/wiki-layout";
import { WikiViewer } from "@/components/wiki-viewer";
import { restoreVersionAction } from "@/actions/wiki";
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

async function History({
  params,
  searchParams,
}: Pick<PageProps<"/projects/[slug]/wiki/[pageId]/history">, "params" | "searchParams">) {
  const actor = await requireUser();
  const { slug, pageId } = await params;
  const wanted = Number((await searchParams).v);
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [page, tree, versions] = await Promise.all([
    loadOr404(() => getPage(actor, project.id, pageId)),
    getTree(actor, project.id),
    listVersions(actor, project.id, pageId),
  ]);
  const selected =
    Number.isInteger(wanted) && wanted > 0 ? await loadOr404(() => getVersion(actor, project.id, pageId, wanted)) : null;
  const base = `/projects/${project.slug}/wiki/${page.id}`;

  return (
    <WikiLayout project={project} tree={tree} actor={actor} activeId={page.id}>
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          title="History"
          description={<>Every save of “{page.title}”. Restoring adds a new version, so nothing is lost.</>}
        />
        <ol className="divide-y rounded-lg border">
          {versions.map((v) => (
            <li
              key={v.version}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 px-4 py-2.5",
                selected?.version === v.version && "bg-accent/50",
              )}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm">
                  <span className="font-mono text-[13px] font-semibold">v{v.version}</span>
                  {v.version === page.currentVersion ? (
                    <Badge variant="outline" className="ml-2">
                      Current
                    </Badge>
                  ) : null}
                  {v.note ? <span className="ml-2">{v.note}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(v.savedAt)} · <span className="text-foreground">{v.savedByLogin}</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Link href={`${base}/history?v=${v.version}`} className={smallButtonClass}>
                  View
                </Link>
                {v.version !== page.currentVersion ? (
                  <ActionForm
                    action={restoreVersionAction}
                    submitLabel="Restore"
                    pendingLabel="Restoring…"
                    size="sm"
                    className="flex items-center gap-2"
                    confirmTitle={`Restore version ${v.version}?`}
                    confirm="It becomes the current page as a new version. Nothing is lost."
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
          <section className="space-y-3 rounded-lg border p-5">
            <p className="text-xs text-muted-foreground">
              Version {selected.version} · {selected.title}
            </p>
            <WikiViewer key={selected.version} content={selected.content} />
          </section>
        ) : null}
      </div>
    </WikiLayout>
  );
}
