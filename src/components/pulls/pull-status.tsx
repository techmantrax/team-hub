import {
  CircleCheck,
  CircleDashed,
  CircleX,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
} from "lucide-react";
import type { CiState, PullState, ReviewDecision } from "@/server/github/gateway";
import { cn } from "@/lib/utils";

const STATE = {
  open: { label: "Open", icon: GitPullRequest, className: "text-success" },
  draft: { label: "Draft", icon: GitPullRequestDraft, className: "text-muted-foreground" },
  merged: { label: "Merged", icon: GitMerge, className: "text-primary" },
  closed: { label: "Closed", icon: GitPullRequestClosed, className: "text-destructive" },
} as const;

/** PR state as an icon (shape differs per state, colour only supports it). */
export function PullStateIcon({ state, draft, className }: { state: PullState; draft?: boolean; className?: string }) {
  const s = STATE[state === "open" && draft ? "draft" : state];
  return <s.icon role="img" aria-label={s.label} className={cn("size-3.5 shrink-0", s.className, className)} />;
}

export function pullStateLabel(state: PullState, draft?: boolean): string {
  return STATE[state === "open" && draft ? "draft" : state].label;
}

const CI = {
  success: { label: "Checks passing", short: "Passing", icon: CircleCheck, className: "text-success" },
  failure: { label: "Checks failing", short: "Failing", icon: CircleX, className: "text-destructive" },
  pending: { label: "Checks running", short: "Running", icon: CircleDashed, className: "text-warning" },
} as const;

/** CI result of a PR's latest commit. Nothing is shown when the repo has no checks. */
export function CiStatus({ ci, withLabel = false, className }: { ci: CiState; withLabel?: boolean; className?: string }) {
  if (ci === "none") return withLabel ? <span className="text-xs text-muted-foreground">No checks</span> : null;
  const c = CI[ci];
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", c.className, className)} title={c.label}>
      <c.icon className="size-3.5 shrink-0" aria-hidden />
      {withLabel ? <span>{c.short}</span> : <span className="sr-only">{c.label}</span>}
    </span>
  );
}

const REVIEW: Record<Exclude<ReviewDecision, null>, string> = {
  approved: "Approved",
  changes_requested: "Changes requested",
  review_required: "Review required",
};

export function ReviewStatus({ decision }: { decision: ReviewDecision }) {
  if (!decision) return null;
  return (
    <span
      className={cn(
        "text-xs",
        decision === "changes_requested"
          ? "text-destructive"
          : decision === "approved"
            ? "text-success"
            : "text-muted-foreground",
      )}
    >
      {REVIEW[decision]}
    </span>
  );
}
