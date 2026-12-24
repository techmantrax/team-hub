import { History, Lock, Pencil } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { Loading, primaryButtonClass, smallButtonClass } from "@/components/common";
import { cn } from "@/lib/utils";
import { WikiLayout } from "@/components/wiki-layout";
import { WikiViewer } from "@/components/wiki-viewer";
import { breakLockAction, deletePageAction } from "@/actions/wiki";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { getPage, getTree } from "@/server/wiki/wiki.service";

export default function WikiPageView({ params }: PageProps<"/projects/[slug]/wiki/[pageId]">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <PageView params={params} />
      </Suspense>
    </PageShell>
  );
}

async function PageView({ params }: Pick<PageProps<"/projects/[slug]/wiki/[pageId]">, "params">) {
  const actor = await requireUser();
  const { slug, pageId } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [page, tree] = await Promise.all([loadOr404(() => getPage(actor, project.id, pageId)), getTree(actor, project.id)]);
  const lockedByOther = page.lock && page.lock.personId !== actor.id;
  const base = `/projects/${project.slug}/wiki/${page.id}`;

  return (
    <WikiLayout project={project} tree={tree} actor={actor} activeId={page.id}>
      <article className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
            <p className="text-xs text-muted-foreground">
              Version {page.currentVersion} · edited {formatDateTime(page.lastEditedAt)} by{" "}
              <span className="text-foreground">{page.lastEditedByLogin}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Link href={`${base}/history`} className={smallButtonClass}>
              <History />
              History
            </Link>
            {lockedByOther ? (
              <span className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[13px] text-muted-foreground">
                <Lock className="size-3.5" aria-hidden />
                {page.lock!.login} is editing
              </span>
            ) : (
              <Link href={`${base}/edit`} className={cn(primaryButtonClass, "h-7")}>
                <Pencil />
                Edit
              </Link>
            )}
          </div>
        </div>
        <WikiViewer content={page.content} />
        {(lockedByOther && actor.role === "admin") || (!page.hasChildren && !lockedByOther) ? (
          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            {lockedByOther && actor.role === "admin" ? (
              <ActionForm
                action={breakLockAction}
                submitLabel={`Clear ${page.lock!.login}'s edit lock`}
                pendingLabel="Clearing…"
                size="sm"
                className="flex items-center gap-2"
                confirmTitle="Clear the edit lock?"
                confirm={`If ${page.lock!.login} is still editing, their next save will be refused.`}
              >
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="pageId" value={page.id} />
              </ActionForm>
            ) : null}
            {!page.hasChildren && !lockedByOther ? (
              <ActionForm
                action={deletePageAction}
                submitLabel="Delete page"
                pendingLabel="Deleting…"
                size="sm"
                destructive
                className="flex items-center gap-2"
                confirmTitle={`Delete "${page.title}"?`}
                confirm="Admins can restore it from the wiki trash."
              >
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="pageId" value={page.id} />
                <input type="hidden" name="slug" value={project.slug} />
              </ActionForm>
            ) : null}
          </div>
        ) : null}
      </article>
    </WikiLayout>
  );
}
