import Link from "next/link";
import type { ReactNode } from "react";
import { PROJECT_TABS, type ProjectTab } from "@/components/layout/nav-config";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Project } from "@/server/projects/projects.service";

export type { ProjectTab };

/** Project title, description, its tabs, and optional actions on the right. */
export function ProjectNav({
  project,
  active,
  actions,
  available = ["overview", "board", "people", "docs", "wiki"],
}: {
  project: Project;
  active: ProjectTab;
  actions?: ReactNode;
  available?: ProjectTab[];
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <span className="truncate">{project.name}</span>
            {project.archived ? <Badge variant="outline">Archived</Badge> : null}
          </h1>
          {project.description ? <p className="text-sm text-muted-foreground">{project.description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <nav aria-label="Project" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1 pb-2">
        {PROJECT_TABS.filter((tab) => available.includes(tab.key)).map((tab) => {
          const isActive = tab.key === active;
          return (
            <Link
              key={tab.key}
              href={`/projects/${project.slug}${tab.path}`}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors [&_svg]:size-3.5",
                isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <tab.icon aria-hidden />
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
