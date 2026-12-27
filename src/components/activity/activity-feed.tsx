import { BookOpen, CircleDot, FileText, GitPullRequest, History, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState, UserAvatar } from "@/components/common";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { ActivityItem } from "@/server/activity/activity.service";
import { activityVerb } from "./activity-text";

const SUBJECT_ICONS: Record<ActivityItem["subject"]["type"], LucideIcon> = {
  issue: CircleDot,
  pull: GitPullRequest,
  wiki: BookOpen,
  document: FileText,
};

/** The subject as a link: "web#4 Fix the header", a wiki page title, or a pull request on GitHub. */
export function ActivitySubjectLink({ item, className }: { item: ActivityItem; className?: string }) {
  const { subject } = item;
  const label = (
    <>
      {subject.number ? (
        <span className="font-mono text-xs text-muted-foreground">
          {subject.repoName}#{subject.number}{" "}
        </span>
      ) : null}
      <span className="font-medium text-foreground">{subject.title}</span>
    </>
  );
  if (!item.href) return <span className={className}>{label}</span>;
  if (subject.type === "pull") {
    return (
      <a href={item.href} target="_blank" rel="noreferrer" className={`hover:underline ${className ?? ""}`}>
        {label}
      </a>
    );
  }
  return (
    <Link href={item.href} className={`hover:underline ${className ?? ""}`}>
      {label}
    </Link>
  );
}

/** A plain list of what happened, newest first. */
export function ActivityFeed({
  items,
  showProject = false,
  emptyText,
}: {
  items: ActivityItem[];
  showProject?: boolean;
  emptyText: string;
}) {
  if (items.length === 0) {
    return (
      <EmptyState icon={History} title="No activity yet">
        {emptyText}
      </EmptyState>
    );
  }
  const now = new Date();
  return (
    <ol className="divide-y rounded-lg border">
      {items.map((item) => {
        const Icon = SUBJECT_ICONS[item.subject.type];
        return (
          <li key={item.id} className="flex items-start gap-3 px-4 py-2.5 text-[13px]">
            {item.actor ? (
              <UserAvatar person={item.actor} size={20} />
            ) : (
              <Icon className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
            )}
            <p className="min-w-0 flex-1 leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">{item.actor?.login ?? "Someone"}</span> {activityVerb(item)}{" "}
              <ActivitySubjectLink item={item} />
              {showProject ? (
                <>
                  {" "}
                  in{" "}
                  <Link href={`/projects/${item.project.slug}`} className="hover:underline">
                    {item.project.name}
                  </Link>
                </>
              ) : null}
              {item.kind === "issue_commented" && item.detail ? (
                <span className="mt-0.5 line-clamp-1 block text-xs">{item.detail.split("\n<sub>")[0]}</span>
              ) : null}
            </p>
            <time
              dateTime={item.at.toISOString()}
              title={formatDateTime(item.at)}
              className="shrink-0 text-xs tabular-nums text-muted-foreground"
            >
              {formatRelative(item.at, now)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
