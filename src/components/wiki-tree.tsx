import Link from "next/link";
import type { TreeNode } from "@/server/wiki/wiki.service";

export function WikiTree({ nodes, slug, activeId }: { nodes: TreeNode[]; slug: string; activeId?: string }) {
  if (nodes.length === 0) return null;
  return (
    <ul className="space-y-1">
      {nodes.map((node) => (
        <li key={node.id}>
          <Link
            href={`/projects/${slug}/wiki/${node.id}`}
            className={`block truncate rounded px-2 py-1 ${node.id === activeId ? "bg-zinc-100 font-medium text-zinc-900" : "text-zinc-700 hover:bg-zinc-50"}`}
          >
            {node.title}
          </Link>
          {node.children.length > 0 ? (
            <div className="ml-3">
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
  return nodes.flatMap((node) => [{ id: node.id, label: `${"— ".repeat(depth)}${node.title}` }, ...flattenTree(node.children, depth + 1)]);
}
