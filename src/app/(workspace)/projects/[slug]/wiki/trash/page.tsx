import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { EmptyState, Loading, PageHeader } from "@/components/common";
import { Trash2 } from "lucide-react";
import { WikiLayout } from "@/components/wiki-layout";
import { restorePageAction } from "@/actions/wiki";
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
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          title="Trash"
          description="Deleted pages. A page restored after its parent was deleted comes back at the top level."
        />
        {deleted.length === 0 ? (
          <EmptyState icon={Trash2} title="The trash is empty" />
        ) : (
          <ul className="divide-y rounded-lg border">
            {deleted.map((page) => (
              <li key={page.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{page.title}</p>
                  <p className="text-xs text-muted-foreground">Deleted {formatDateTime(page.deletedAt)}</p>
                </div>
                <ActionForm
                  action={restorePageAction}
                  submitLabel="Restore"
                  pendingLabel="Restoring…"
                  size="sm"
                  className="flex items-center gap-2"
                >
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
