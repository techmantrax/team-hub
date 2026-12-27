import { CircleDot, ListFilter, MessageSquare, Search, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AvatarStack, EmptyState, ghostButtonClass, inputClass, selectClass, smallButtonClass } from "@/components/common";
import { FilterForm } from "@/components/common/filter-form";
import { PriorityIcon, TypeIcon } from "@/components/issues/issue-fields";
import { IssueLabel } from "@/components/issues/issue-label";
import { IssueStatusIcon } from "@/components/issues/issue-status";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ISSUE_TYPES, PRIORITIES, PRIORITY_TITLES, TYPE_TITLES, isFieldLabel } from "@/server/issues/fields";
import type { IssueList } from "@/server/issues/issues.service";
import { isFiltered, listHref, type IssueListParams } from "@/server/issues/list-params";
import { COLUMN_TITLES, isStatusLabel } from "@/server/issues/status";

type Option = { value: string; label: string };

const STATES: Array<{ key: IssueListParams["state"]; label: string }> = [
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
  { key: "all", label: "All" },
];

/** State tabs and the filter form. A plain GET form, so filters are in the URL and can be shared. */
export function IssueFilterBar({
  base,
  params,
  people,
  repos = [],
  projects = [],
  actions,
}: {
  base: string;
  params: IssueListParams;
  people: Option[];
  repos?: Option[];
  projects?: Option[];
  /** Shown at the right of the state tabs, e.g. a New issue button. */
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Issue state" className="flex flex-wrap gap-1">
          {STATES.map((s) => (
            <Link
              key={s.key}
              href={listHref(base, params, { state: s.key, column: "" })}
              aria-current={s.key === params.state && !params.column ? "page" : undefined}
              className={cn(
                "inline-flex h-7 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors",
                s.key === params.state && !params.column
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {s.label}
            </Link>
          ))}
        </nav>
        {actions}
      </div>
      <FilterForm action={base} className="flex flex-wrap items-center gap-2">
        {params.state !== "open" ? <input type="hidden" name="state" value={params.state} /> : null}
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            name="q"
            defaultValue={params.q}
            placeholder="Search title or #number"
            aria-label="Search issues"
            className={cn(inputClass, "h-8 w-56 pl-8")}
          />
        </div>
        {projects.length > 0 ? (
          <Select name="project" value={params.project} label="Project" empty="All projects" options={projects} width="w-40" />
        ) : null}
        <Select
          name="column"
          value={params.column}
          label="Status"
          empty="Any status"
          options={(["todo", "in_progress", "review"] as const).map((c) => ({ value: c, label: COLUMN_TITLES[c] }))}
          width="w-32"
        />
        <Select
          name="type"
          value={params.type}
          label="Type"
          empty="Any type"
          options={[...ISSUE_TYPES.map((t) => ({ value: t, label: TYPE_TITLES[t] })), { value: "none", label: "No type" }]}
          width="w-28"
        />
        <Select
          name="priority"
          value={params.priority}
          label="Priority"
          empty="Any priority"
          options={[...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_TITLES[p] })), { value: "none", label: "No priority" }]}
          width="w-32"
        />
        <Select
          name="assignee"
          value={params.assignee}
          label="Assignee"
          empty="Anyone"
          options={[{ value: "me", label: "Assigned to me" }, { value: "none", label: "Unassigned" }, ...people]}
          width="w-40"
        />
        {repos.length > 1 ? (
          <Select name="repo" value={params.repo} label="Repo" empty="All repos" options={repos} width="w-36" />
        ) : null}
        <Select
          name="sort"
          value={params.sort === "updated" ? "" : params.sort}
          label="Sort"
          empty="Recently updated"
          options={[
            { value: "created", label: "Newest" },
            { value: "priority", label: "Priority" },
          ]}
          width="w-44"
        />
        <button type="submit" className={smallButtonClass}>
          <ListFilter />
          Filter
        </button>
        {isFiltered(params) ? (
          <Link
            href={listHref(base, params, { q: "", column: "", type: "", priority: "", assignee: "", repo: "", project: "" })}
            className={cn(ghostButtonClass, "h-7 text-muted-foreground")}
          >
            <X />
            Clear
          </Link>
        ) : null}
      </FilterForm>
    </div>
  );
}

function Select({
  name,
  value,
  label,
  empty,
  options,
  width,
}: {
  name: string;
  value: string;
  label: string;
  empty: string;
  options: Option[];
  width: string;
}) {
  return (
    <select name={name} defaultValue={value} aria-label={label} className={cn(selectClass, width)}>
      <option value="">{empty}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Issues as rows: priority, status, number, title with labels, type, assignees, last change. */
export function IssueTable({
  list,
  showProject = false,
  emptyText,
}: {
  list: IssueList;
  showProject?: boolean;
  emptyText: string;
}) {
  if (list.items.length === 0) {
    return (
      <EmptyState icon={CircleDot} title="No issues match">
        {emptyText}
      </EmptyState>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground tabular-nums">
        {list.total > list.items.length
          ? `Showing ${list.items.length} of ${list.total}. Narrow the filters to see the rest.`
          : `${list.total} issue${list.total === 1 ? "" : "s"}`}
      </p>
      <ul className="divide-y rounded-lg border">
        {list.items.map((issue) => {
          const labels = issue.labels.filter((l) => !isStatusLabel(l.name) && !isFieldLabel(l.name));
          return (
            <li key={issue.id} className="flex items-start gap-3 px-4 py-2.5 hover:bg-accent/40">
              <span className="mt-0.5 flex items-center gap-2">
                <PriorityIcon priority={issue.priority} />
                <IssueStatusIcon column={issue.column} />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <Link
                    href={`/projects/${issue.projectSlug}/issues/${issue.id}`}
                    className="text-sm font-medium hover:underline"
                  >
                    {issue.title}
                  </Link>
                  {labels.map((l) => (
                    <IssueLabel key={l.name} name={l.name} color={l.color} />
                  ))}
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-mono">
                    {issue.repoName}#{issue.number}
                  </span>
                  {showProject ? <span>{issue.projectName}</span> : null}
                  {issue.type ? (
                    <span className="inline-flex items-center gap-1">
                      <TypeIcon type={issue.type} className="size-3" />
                      {TYPE_TITLES[issue.type]}
                    </span>
                  ) : null}
                  {issue.commentsCount > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="size-3" aria-hidden />
                      <span className="tabular-nums">{issue.commentsCount}</span>
                      <span className="sr-only">comments</span>
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {issue.assignees.length > 0 ? <AvatarStack people={issue.assignees} size={20} /> : null}
                <span className="hidden w-24 text-right text-xs text-muted-foreground tabular-nums sm:inline">
                  {formatDate(issue.updatedAt)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
