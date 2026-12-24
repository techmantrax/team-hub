import { FileText } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { TreeNode } from "@/server/wiki/wiki.service";

export function WikiTree({ nodes, slug, activeId }: { nodes: TreeNode[]; slug: string; activeId?: string }) {
  if (nodes.length === 0) return null;
  return (
    <ul className="space-y-px">
      {nodes.map((node) => (
        <li key={node.id}>
          <Link
            href={`/projects/${slug}/wiki/${node.id}`}
            aria-current={node.id === activeId ? "page" : undefined}
            className={cn(
              "flex h-7 items-center gap-2 rounded-md px-2 text-[13px] transition-colors",
              node.id === activeId
                ? "bg-accent font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <FileText className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{node.title}</span>
          </Link>
          {node.children.length > 0 ? (
            <div className="ml-3.5 border-l pl-1.5">
              <WikiTree nodes={node.children} slug={slug} activeId={activeId} />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Every page as (id, title with indentation) for the "parent page" picker. */
export function flattenTree(nodes: TreeNode[], depth = 0): Array<{ id: string; label: string }> {
  return nodes.flatMap((node) => [
    { id: node.id, label: `${"— ".repeat(depth)}${node.title}` },
    ...flattenTree(node.children, depth + 1),
  ]);
}
