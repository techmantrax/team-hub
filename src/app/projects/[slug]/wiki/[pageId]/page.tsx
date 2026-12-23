import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { Loading, buttonClass, primaryButtonClass } from "@/components/ui";
import { WikiLayout } from "@/components/wiki-layout";
import { WikiViewer } from "@/components/wiki-viewer";
import { breakLockAction, deletePageAction } from "@/app/projects/wiki-actions";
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
      <article className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{page.title}</h1>
            <p className="text-sm text-zinc-500">
              Version {page.currentVersion} · edited {formatDateTime(page.lastEditedAt)} by {page.lastEditedByLogin} ·{" "}
              <Link href={`${base}/history`} className="underline">
                History
              </Link>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lockedByOther ? (
              <span className="text-sm text-zinc-600">{page.lock!.login} is editing</span>
            ) : (
              <Link href={`${base}/edit`} className={primaryButtonClass}>
                Edit
              </Link>
            )}
          </div>
        </div>
        <WikiViewer content={page.content} />
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-4">
          {lockedByOther && actor.role === "admin" ? (
            <ActionForm
              action={breakLockAction}
              submitLabel={`Clear ${page.lock!.login}'s edit lock`}
              pendingLabel="…"
              className="flex items-center gap-2"
              confirm={`Clear the lock? Unsaved changes ${page.lock!.login} is making will be refused when they save.`}
            >
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="pageId" value={page.id} />
            </ActionForm>
          ) : null}
          {!page.hasChildren && !lockedByOther ? (
            <ActionForm
              action={deletePageAction}
              submitLabel="Delete page"
              pendingLabel="…"
              className="flex items-center gap-2"
              confirm={`Delete "${page.title}"? Admins can restore it from the trash.`}
            >
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="pageId" value={page.id} />
              <input type="hidden" name="slug" value={project.slug} />
            </ActionForm>
          ) : null}
          <Link href={`${base}/history`} className={buttonClass}>
            History
          </Link>
        </div>
      </article>
    </WikiLayout>
  );
}
