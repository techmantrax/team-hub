import { Badge } from "@/components/ui/badge";
import { ProjectTabs, ProjectTabsSkeleton } from "@/components/project-tabs";
import type { Project } from "@/server/projects/projects.service";

/**
 * Project name, description and tabs. Rendered once by the project layout, so it
 * stays on screen while you switch tabs; only the tab's content loads.
 */
export function ProjectHeader({ project }: { project: Project }) {
  return (
    <div className="space-y-3">
      <div className="min-w-0 space-y-0.5">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <span className="truncate">{project.name}</span>
          {project.archived ? <Badge variant="outline">Archived</Badge> : null}
        </h1>
        {project.description ? <p className="text-[13px] text-muted-foreground">{project.description}</p> : null}
      </div>
      <ProjectTabs slug={project.slug} />
    </div>
  );
}

/** Same footprint as the header, shown only on the first load of a project. */
export function ProjectHeaderSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-7 w-48 animate-pulse rounded-md bg-muted" />
      <ProjectTabsSkeleton />
    </div>
  );
}
