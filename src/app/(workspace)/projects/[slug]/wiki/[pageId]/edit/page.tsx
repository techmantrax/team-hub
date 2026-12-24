import { Suspense } from "react";
import { Loading } from "@/components/common";
import { WikiEditor } from "@/components/wiki-editor";
import { requireUser } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { getPage } from "@/server/wiki/wiki.service";

export default function WikiEditPage({ params }: PageProps<"/projects/[slug]/wiki/[pageId]/edit">) {
  return (
    <>
      <Suspense fallback={<Loading />}>
        <EditView params={params} />
      </Suspense>
    </>
  );
}

async function EditView({ params }: Pick<PageProps<"/projects/[slug]/wiki/[pageId]/edit">, "params">) {
  const actor = await requireUser();
  const { slug, pageId } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const page = await loadOr404(() => getPage(actor, project.id, pageId));
  return (
    <div className="space-y-6">
      <WikiEditor
        projectId={project.id}
        pageId={page.id}
        slug={project.slug}
        title={page.title}
        content={page.content}
        baseVersion={page.currentVersion}
      />
    </div>
  );
}
