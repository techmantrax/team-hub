import { Bug, Lightbulb, SquareCheck, type LucideIcon } from "lucide-react";
import { PRIORITY_TITLES, TYPE_TITLES, type IssueType, type Priority } from "@/server/issues/fields";
import { cn } from "@/lib/utils";

/**
 * Priority as signal bars (low = 1, medium = 2, high = 3) and a filled mark for urgent.
 * Shape carries the meaning; only urgent gets colour, so it stands out on a busy list.
 */
export function PriorityIcon({ priority, className }: { priority: Priority | null; className?: string }) {
  const label = priority ? `Priority: ${PRIORITY_TITLES[priority]}` : "No priority";
  if (priority === "urgent") {
    return (
      <svg viewBox="0 0 14 14" role="img" aria-label={label} className={cn("size-3.5 shrink-0 text-destructive", className)}>
        <title>{label}</title>
        <rect x="1" y="1" width="12" height="12" rx="3" fill="currentColor" />
        <path d="M7 3.8v4" stroke="var(--background)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="7" cy="10.2" r="0.95" fill="var(--background)" />
      </svg>
    );
  }
  const filled = priority === "high" ? 3 : priority === "medium" ? 2 : priority === "low" ? 1 : 0;
  return (
    <svg viewBox="0 0 14 14" role="img" aria-label={label} className={cn("size-3.5 shrink-0 text-muted-foreground", className)}>
      <title>{label}</title>
      {priority === null
        ? [2, 6, 10].map((x) => (
            <rect key={x} x={x - 1} y="6.25" width="2.5" height="1.5" rx="0.5" fill="currentColor" opacity="0.6" />
          ))
        : [0, 1, 2].map((i) => (
            <rect
              key={i}
              x={1.5 + i * 4}
              y={9 - i * 3}
              width="3"
              height={4 + i * 3}
              rx="0.75"
              fill="currentColor"
              opacity={i < filled ? 1 : 0.25}
              className={i < filled ? "text-foreground" : undefined}
            />
          ))}
    </svg>
  );
}

const TYPE_ICONS: Record<IssueType, LucideIcon> = { bug: Bug, feature: Lightbulb, task: SquareCheck };

export function TypeIcon({ type, className }: { type: IssueType; className?: string }) {
  const Icon = TYPE_ICONS[type];
  return <Icon className={cn("size-3.5 shrink-0 text-muted-foreground", className)} aria-label={TYPE_TITLES[type]} />;
}

/** Icon and word, for the issue page and list cells. */
export function TypeBadge({ type }: { type: IssueType | null }) {
  if (!type) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <TypeIcon type={type} />
      {TYPE_TITLES[type]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority | null }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <PriorityIcon priority={priority} />
      {priority ? PRIORITY_TITLES[priority] : <span className="text-muted-foreground">No priority</span>}
    </span>
  );
}
