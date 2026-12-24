import { cn } from "@/lib/utils";

export type IssueColumn = "todo" | "in_progress" | "review" | "done";

export const COLUMN_LABELS: Record<IssueColumn, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "Review",
  done: "Done",
};

const COLOUR: Record<IssueColumn, string> = {
  todo: "text-muted-foreground",
  in_progress: "text-warning",
  review: "text-info",
  done: "text-success",
};

/** How far along the ring is filled: shape carries the meaning, colour only supports it. */
const FILL: Record<IssueColumn, number> = { todo: 0, in_progress: 0.5, review: 0.75, done: 1 };

/** A ring that fills as an issue moves To do → In progress → Review, and a check for Done. */
export function IssueStatusIcon({ column, className }: { column: IssueColumn; className?: string }) {
  const label = COLUMN_LABELS[column];
  const fill = FILL[column];
  return (
    <svg viewBox="0 0 14 14" role="img" aria-label={label} className={cn("size-3.5 shrink-0", COLOUR[column], className)}>
      <title>{label}</title>
      {column === "done" ? (
        <>
          <circle cx="7" cy="7" r="6" fill="currentColor" />
          <path
            d="M4.2 7.2l1.9 1.9 3.7-3.9"
            fill="none"
            stroke="var(--background)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle cx="7" cy="7" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
          {fill > 0 ? <path d={pie(fill)} fill="currentColor" /> : null}
        </>
      )}
    </svg>
  );
}

function pie(fraction: number): string {
  const r = 3.25;
  const angle = fraction * 2 * Math.PI;
  const x = 7 + r * Math.sin(angle);
  const y = 7 - r * Math.cos(angle);
  const large = fraction > 0.5 ? 1 : 0;
  return `M7 7 L7 ${7 - r} A${r} ${r} 0 ${large} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z`;
}

/** Icon plus label, for issue headers and selects. */
export function IssueStatus({ column }: { column: IssueColumn }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px]">
      <IssueStatusIcon column={column} />
      {COLUMN_LABELS[column]}
    </span>
  );
}
