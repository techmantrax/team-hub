import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { ProjectNav } from "@/components/project-nav";
import { inputClass } from "@/components/ui";
import { WikiTree, flattenTree } from "@/components/wiki-tree";
import { createPageAction } from "@/app/projects/wiki-actions";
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
      <div className="grid grid-cols-1 gap-8 md:grid-cols-[15rem_1fr]">
        <aside className="space-y-6 text-sm">
          <WikiTree nodes={tree} slug={project.slug} activeId={activeId} />
          <details className="space-y-2" open={tree.length === 0}>
            <summary className="cursor-pointer font-medium">New page</summary>
            <ActionForm action={createPageAction} submitLabel="Create" pendingLabel="Creating…" className="mt-2 space-y-2">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="slug" value={project.slug} />
              <input name="title" required maxLength={150} placeholder="Title" aria-label="New page title" className={inputClass} />
              {options.length > 0 ? (
                <select name="parentId" defaultValue={activeId ?? ""} aria-label="Parent page" className={inputClass}>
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
            <Link href={`/projects/${project.slug}/wiki/trash`} className="block text-zinc-500 underline">
              Trash
            </Link>
          ) : null}
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
