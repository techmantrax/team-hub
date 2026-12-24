"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PROJECT_TABS, projectTabFor } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

const tabClass =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors [&_svg]:size-3.5";

/** The project's tabs. Issue pages count as the Board, document pages as Documents. */
export function ProjectTabs({ slug }: { slug: string }) {
  const active = projectTabFor(usePathname(), slug);
  return (
    <nav aria-label="Project" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1 pb-2">
      {PROJECT_TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={`/projects/${slug}${tab.path}`}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              tabClass,
              isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <tab.icon aria-hidden />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ProjectTabsSkeleton() {
  return (
    <div className="-mx-1 flex gap-1 border-b px-1 pb-2">
      {PROJECT_TABS.map((tab) => (
        <span key={tab.key} className={cn(tabClass, "text-muted-foreground")}>
          <tab.icon aria-hidden />
          {tab.label}
        </span>
      ))}
    </div>
  );
}
