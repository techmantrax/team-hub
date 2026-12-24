import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { ProjectNav } from "@/components/project-nav";
import { ghostButtonClass, inputClass, selectClass } from "@/components/common";
import { cn } from "@/lib/utils";
import { WikiTree, flattenTree } from "@/components/wiki-tree";
import { createPageAction } from "@/actions/wiki";
import type { Person } from "@/server/people/people.service";
import type { Project } from "@/server/projects/projects.service";
import type { TreeNode } from "@/server/wiki/wiki.service";

/** Wiki screens: the page tree and "New page" on the left, the page on the right. */
export function WikiLayout({
  project,
  tree,
  actor,
  activeId,
  children,
}: {
  project: Project;
  tree: TreeNode[];
  actor: Person;
  activeId?: string;
  children: ReactNode;
}) {
  const options = flattenTree(tree);
  return (
    <div className="space-y-6">
      <ProjectNav project={project} active="wiki" />
      <div className="grid grid-cols-1 gap-8 md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="space-y-4 md:border-r md:pr-4">
          <div className="flex items-center justify-between px-2">
            <h2 className="text-xs font-medium text-muted-foreground">Pages</h2>
          </div>
          {tree.length > 0 ? (
            <WikiTree nodes={tree} slug={project.slug} activeId={activeId} />
          ) : (
            <p className="px-2 text-[13px] text-muted-foreground">No pages yet.</p>
          )}
          <details className="group space-y-2" open={tree.length === 0}>
            <summary
              className={cn(
                ghostButtonClass,
                "h-7 w-full cursor-pointer list-none justify-start px-2 text-muted-foreground [&::-webkit-details-marker]:hidden",
              )}
            >
              <Plus />
              New page
            </summary>
            <ActionForm
              action={createPageAction}
              submitLabel="Create page"
              pendingLabel="Creating…"
              size="sm"
              className="space-y-2 px-1 pt-1"
            >
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="slug" value={project.slug} />
              <input
                name="title"
                required
                maxLength={150}
                placeholder="Page title"
                aria-label="New page title"
                className={inputClass}
              />
              {options.length > 0 ? (
                <select name="parentId" defaultValue={activeId ?? ""} aria-label="Parent page" className={selectClass}>
                  <option value="">Top level</option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : null}
            </ActionForm>
          </details>
          {actor.role === "admin" ? (
            <Link
              href={`/projects/${project.slug}/wiki/trash`}
              className={cn(ghostButtonClass, "h-7 w-full justify-start px-2 text-muted-foreground")}
            >
              <Trash2 />
              Trash
            </Link>
          ) : null}
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
