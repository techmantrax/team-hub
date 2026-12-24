import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { ProjectHeader, ProjectHeaderSkeleton } from "@/components/project-nav";
import { requireUser } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug } from "@/server/projects/projects.service";

/**
 * Every project screen shares this frame: the same width, and a header with the
 * project's tabs that stays put while you switch tabs. Each page streams in below.
 */
export default function ProjectLayout({ children, params }: LayoutProps<"/projects/[slug]">) {
  return (
    <PageShell className="max-w-6xl">
      <Suspense fallback={<ProjectHeaderSkeleton />}>
        <Header params={params} />
      </Suspense>
      {children}
    </PageShell>
  );
}

async function Header({ params }: { params: Promise<{ slug: string }> }) {
  const actor = await requireUser();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  return <ProjectHeader project={project} />;
}
