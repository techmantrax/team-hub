import type { NotificationReason } from "@/server/activity/activity.model";
import type { ActivityItem } from "@/server/activity/activity.service";
import { COLUMN_TITLES, type Column } from "@/server/issues/status";

/** The verb part of "boss <closed> web#4 Fix the header". */
export function activityVerb(item: Pick<ActivityItem, "kind" | "detail">): string {
  const column = item.detail && item.detail in COLUMN_TITLES ? COLUMN_TITLES[item.detail as Column] : item.detail;
  switch (item.kind) {
    case "issue_opened":
      return "opened";
    case "issue_closed":
      return "closed";
    case "issue_reopened":
      return "reopened";
    case "issue_moved":
      return `moved to ${column ?? "a new column"}`;
    case "issue_assigned":
      return `assigned ${item.detail ?? "someone"} to`;
    case "issue_commented":
      return "commented on";
    case "pull_opened":
      return "opened pull request";
    case "pull_merged":
      return "merged pull request";
    case "pull_closed":
      return "closed pull request";
    case "pull_review_requested":
      return `asked ${item.detail ?? "someone"} to review`;
    case "wiki_created":
      return "created wiki page";
    case "wiki_edited":
      return "edited wiki page";
    case "document_uploaded":
      return item.detail && item.detail !== "v1" ? `uploaded ${item.detail} of` : "uploaded";
  }
}

export const REASON_TEXT: Record<NotificationReason, string> = {
  assigned: "Assigned to you",
  review_requested: "Review requested",
  mentioned: "Mentioned you",
  commented: "New comment",
  state_changed: "Status changed",
};
