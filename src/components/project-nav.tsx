import Link from "next/link";
import type { Project } from "@/server/projects/projects.service";

const TABS = [
  { key: "overview", label: "Overview", path: "" },
  { key: "board", label: "Board", path: "/board" },
  { key: "people", label: "Who's on what", path: "/people" },
  { key: "docs", label: "Documents", path: "/docs" },
  { key: "wiki", label: "Wiki", path: "/wiki" },
] as const;

export type ProjectTab = (typeof TABS)[number]["key"];

/** Project title, description and its tabs. Tabs for later milestones appear as they are built. */
export function ProjectNav({
  project,
  active,
  available = ["overview", "board", "people", "docs", "wiki"],
}: {
  project: Project;
  active: ProjectTab;
  available?: ProjectTab[];
}) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">
          {project.name}
          {project.archived ? <span className="ml-2 text-sm font-normal text-zinc-500">(archived)</span> : null}
        </h1>
        {project.description ? <p className="text-sm text-zinc-600">{project.description}</p> : null}
      </div>
      <nav className="flex gap-5 border-b border-zinc-200 text-sm">
        {TABS.filter((tab) => available.includes(tab.key)).map((tab) => (
          <Link
            key={tab.key}
            href={`/projects/${project.slug}${tab.path}`}
            className={
              tab.key === active
                ? "-mb-px border-b-2 border-zinc-900 pb-2 font-medium text-zinc-900"
                : "pb-2 text-zinc-500 hover:text-zinc-900"
            }
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
