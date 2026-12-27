import { COLUMNS, type Column } from "@/server/issues/status";
import { ISSUE_TYPES, PRIORITIES, type IssueType, type Priority } from "@/server/issues/fields";
import type { IssueListFilters, IssueSort } from "@/server/issues/issues.service";

type Query = Record<string, string | string[] | undefined>;

/** The raw query values a list was asked for, so the filter form can show them back. */
export type IssueListParams = {
  q: string;
  state: "open" | "closed" | "all";
  column: string;
  type: string;
  priority: string;
  assignee: string;
  repo: string;
  project: string;
  sort: IssueSort;
};

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function pick<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Reads ?q=&state=&column=&type=&priority=&assignee=&repo=&project=&sort= ; unknown values are ignored. */
export function parseIssueListParams(query: Query): IssueListParams {
  return {
    q: one(query.q).slice(0, 200),
    state: pick(one(query.state), ["open", "closed", "all"] as const, "open"),
    column: pick(one(query.column), [...COLUMNS.filter((c) => c !== "done"), ""], ""),
    type: pick(one(query.type), [...ISSUE_TYPES, "none", ""], ""),
    priority: pick(one(query.priority), [...PRIORITIES, "none", ""], ""),
    assignee: /^(me|none|\d{1,12})$/.test(one(query.assignee)) ? one(query.assignee) : "",
    repo: /^[a-f0-9]{24}$/i.test(one(query.repo)) ? one(query.repo) : "",
    project: /^[a-z0-9-]{1,80}$/.test(one(query.project)) ? one(query.project) : "",
    sort: pick(one(query.sort), ["updated", "created", "priority"] as const, "updated"),
  };
}

/** Turns the params into service filters. "me" is the signed-in person. */
export function toListFilters(params: IssueListParams, me: number): IssueListFilters {
  return {
    q: params.q || undefined,
    state: params.state,
    column: (params.column || undefined) as Column | undefined,
    type: (params.type || undefined) as IssueType | "none" | undefined,
    priority: (params.priority || undefined) as Priority | "none" | undefined,
    assignee:
      params.assignee === "me" ? me : params.assignee === "none" ? "none" : params.assignee ? Number(params.assignee) : undefined,
    repoId: params.repo || undefined,
    sort: params.sort,
  };
}

/** The same list with some params changed; defaults are left out so URLs stay short. */
export function listHref(base: string, params: IssueListParams, change: Partial<IssueListParams> = {}): string {
  const next = { ...params, ...change };
  const defaults: IssueListParams = {
    q: "",
    state: "open",
    column: "",
    type: "",
    priority: "",
    assignee: "",
    repo: "",
    project: "",
    sort: "updated",
  };
  const search = new URLSearchParams();
  for (const key of Object.keys(defaults) as Array<keyof IssueListParams>) {
    if (next[key] !== defaults[key]) search.set(key, next[key]);
  }
  const qs = search.toString();
  return qs ? `${base}?${qs}` : base;
}

export function isFiltered(params: IssueListParams): boolean {
  return Boolean(params.q || params.column || params.type || params.priority || params.assignee || params.repo || params.project);
}
