import type { LabelSpec } from "@/server/github/gateway";
import { PRODUCT_NAME } from "@/lib/brand";

/**
 * Issue type and priority are GitHub labels too, like board status (decision D37):
 * "type: bug", "priority: high". GitHub stays the source of truth and anyone working
 * on GitHub sees the same thing. They are read from the labels each time, so an issue
 * labelled on GitHub shows up correctly without a re-sync or a stored copy.
 */
export const ISSUE_TYPES = ["bug", "feature", "task"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TYPE_TITLES: Record<IssueType, string> = { bug: "Bug", feature: "Feature", task: "Task" };
export const PRIORITY_TITLES: Record<Priority, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

export const TYPE_LABELS: ReadonlyArray<LabelSpec & { value: IssueType }> = [
  { value: "bug", name: "type: bug", color: "d73a4a", description: `${PRODUCT_NAME}: Bug` },
  { value: "feature", name: "type: feature", color: "a2eeef", description: `${PRODUCT_NAME}: Feature` },
  { value: "task", name: "type: task", color: "c5def5", description: `${PRODUCT_NAME}: Task` },
];

export const PRIORITY_LABELS: ReadonlyArray<LabelSpec & { value: Priority }> = [
  { value: "urgent", name: "priority: urgent", color: "b60205", description: `${PRODUCT_NAME}: Urgent` },
  { value: "high", name: "priority: high", color: "d93f0b", description: `${PRODUCT_NAME}: High priority` },
  { value: "medium", name: "priority: medium", color: "fbca04", description: `${PRODUCT_NAME}: Medium priority` },
  { value: "low", name: "priority: low", color: "0e8a16", description: `${PRODUCT_NAME}: Low priority` },
];

const TYPE_BY_LABEL = new Map(TYPE_LABELS.map((l) => [l.name.toLowerCase(), l.value]));
const PRIORITY_BY_LABEL = new Map(PRIORITY_LABELS.map((l) => [l.name.toLowerCase(), l.value]));

export function isTypeLabel(name: string): boolean {
  return TYPE_BY_LABEL.has(name.toLowerCase());
}

export function isPriorityLabel(name: string): boolean {
  return PRIORITY_BY_LABEL.has(name.toLowerCase());
}

/** The issue's type. If someone added two type labels on GitHub, the first in our list (bug) wins. */
export function typeFor(labelNames: readonly string[]): IssueType | null {
  const found = new Set(labelNames.map((n) => TYPE_BY_LABEL.get(n.toLowerCase())).filter(Boolean));
  return ISSUE_TYPES.find((t) => found.has(t)) ?? null;
}

/** The issue's priority. If there are two priority labels, the more urgent one wins. */
export function priorityFor(labelNames: readonly string[]): Priority | null {
  const found = new Set(labelNames.map((n) => PRIORITY_BY_LABEL.get(n.toLowerCase())).filter(Boolean));
  return PRIORITIES.find((p) => found.has(p)) ?? null;
}

export function typeLabel(value: IssueType): LabelSpec {
  const { name, color, description } = TYPE_LABELS.find((l) => l.value === value)!;
  return { name, color, description };
}

export function priorityLabel(value: Priority): LabelSpec {
  const { name, color, description } = PRIORITY_LABELS.find((l) => l.value === value)!;
  return { name, color, description };
}

/** Sort key: urgent first, no priority last. */
export function priorityRank(value: Priority | null): number {
  return value === null ? PRIORITIES.length : PRIORITIES.indexOf(value);
}

/** Labels that the workspace shows as its own fields, not as plain labels. */
export function isFieldLabel(name: string): boolean {
  return isTypeLabel(name) || isPriorityLabel(name);
}

/** Case-insensitive matchers for "labels.name", for filtering stored issues by type or priority. */
export function labelMatcher(spec: LabelSpec): RegExp {
  return new RegExp(`^${spec.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
}
