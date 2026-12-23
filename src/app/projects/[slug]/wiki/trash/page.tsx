import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { EmptyState, Loading } from "@/components/ui";
import { WikiLayout } from "@/components/wiki-layout";
import { restorePageAction } from "@/app/projects/wiki-actions";
import { formatDateTime } from "@/lib/format";
import { requireAdminPage } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { getTree, listDeletedPages } from "@/server/wiki/wiki.service";

export default function WikiTrashPage({ params }: PageProps<"/projects/[slug]/wiki/trash">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <Trash params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Trash({ params }: Pick<PageProps<"/projects/[slug]/wiki/trash">, "params">) {
  const actor = await requireAdminPage();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [tree, deleted] = await Promise.all([getTree(actor, project.id), listDeletedPages(actor, project.id)]);

  return (
    <WikiLayout project={project} tree={tree} actor={actor}>
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Trash</h1>
        {deleted.length === 0 ? (
          <EmptyState>The trash is empty.</EmptyState>
        ) : (
          <ul className="divide-y divide-zinc-200 border-y border-zinc-200 text-sm">
            {deleted.map((page) => (
              <li key={page.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {page.title} <span className="text-zinc-500">· deleted {formatDateTime(page.deletedAt)}</span>
                </span>
                <ActionForm action={restorePageAction} submitLabel="Restore" pendingLabel="…" className="flex items-center gap-2">
                  <input type="hidden" name="projectId" value={project.id} />
                  <input type="hidden" name="pageId" value={page.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </div>
    </WikiLayout>
  );
}
