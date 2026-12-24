import { BookOpen } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { EmptyState, Loading } from "@/components/common";
import { WikiLayout } from "@/components/wiki-layout";
import { requireUser } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { getTree } from "@/server/wiki/wiki.service";

export default function WikiIndexPage({ params }: PageProps<"/projects/[slug]/wiki">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <WikiIndex params={params} />
      </Suspense>
    </PageShell>
  );
}

async function WikiIndex({ params }: Pick<PageProps<"/projects/[slug]/wiki">, "params">) {
  const actor = await requireUser();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const tree = await getTree(actor, project.id);
  if (tree.length > 0) redirect(`/projects/${project.slug}/wiki/${tree[0].id}`);
  return (
    <WikiLayout project={project} tree={tree} actor={actor}>
      <EmptyState icon={BookOpen} title="No pages yet">
        Create the first page with “New page” on the left.
      </EmptyState>
    </WikiLayout>
  );
}
