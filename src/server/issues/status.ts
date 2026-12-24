import type { LabelSpec } from "@/server/github/gateway";
import { PRODUCT_NAME } from "@/lib/brand";

/**
 * Board columns are stored on GitHub as labels (decision D2).
 * Done is not a label: a closed issue is Done.
 */
export const COLUMNS = ["todo", "in_progress", "review", "done"] as const;
export type Column = (typeof COLUMNS)[number];

export const COLUMN_TITLES: Record<Column, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "Review",
  done: "Done",
};

export const STATUS_LABELS: ReadonlyArray<LabelSpec & { column: Exclude<Column, "done"> }> = [
  { column: "todo", name: "status: todo", color: "ededed", description: `${PRODUCT_NAME} board: To do` },
  { column: "in_progress", name: "status: in-progress", color: "fbca04", description: `${PRODUCT_NAME} board: In progress` },
  { column: "review", name: "status: review", color: "1d76db", description: `${PRODUCT_NAME} board: Review` },
];

const LABEL_TO_COLUMN = new Map(STATUS_LABELS.map((l) => [l.name.toLowerCase(), l.column]));

export function isStatusLabel(name: string): boolean {
  return LABEL_TO_COLUMN.has(name.toLowerCase());
}

/**
 * Which column an issue sits in. Closed → Done. Otherwise the furthest-along status
 * label wins if someone added more than one. No status label → To do.
 */
export function columnFor(state: "open" | "closed", labelNames: readonly string[]): Column {
  if (state === "closed") return "done";
  let best: Column = "todo";
  for (const name of labelNames) {
    const column = LABEL_TO_COLUMN.get(name.toLowerCase());
    if (column && COLUMNS.indexOf(column) > COLUMNS.indexOf(best)) best = column;
  }
  return best;
}

export function labelFor(column: Exclude<Column, "done">): string {
  return STATUS_LABELS.find((l) => l.column === column)!.name;
}
