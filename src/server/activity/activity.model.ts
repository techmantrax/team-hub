import { Schema, type InferSchemaType } from "mongoose";
import { modelGetter } from "@/server/db/model";

export const ACTIVITY_KINDS = [
  "issue_opened",
  "issue_closed",
  "issue_reopened",
  "issue_moved",
  "issue_assigned",
  "issue_commented",
  "pull_opened",
  "pull_merged",
  "pull_closed",
  "pull_review_requested",
  "wiki_created",
  "wiki_edited",
  "document_uploaded",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const NOTIFICATION_REASONS = ["assigned", "review_requested", "mentioned", "commented", "state_changed"] as const;
export type NotificationReason = (typeof NOTIFICATION_REASONS)[number];

const actorSchema = new Schema(
  {
    githubId: { type: Number, required: true },
    login: { type: String, required: true },
    avatarUrl: { type: String, default: null },
    isBot: { type: Boolean, default: false },
  },
  { _id: false },
);

const subjectSchema = new Schema(
  {
    type: { type: String, enum: ["issue", "pull", "wiki", "document"], required: true },
    /** Stable across webhook and workspace writes, e.g. "issue:<GitHub id>". Used to drop GitHub's echoes of our own writes. */
    key: { type: String, required: true },
    /** Our document id (issue, wiki page, document), for links inside the workspace. */
    id: { type: String, default: null },
    title: { type: String, required: true },
    number: { type: Number, default: null },
    repoName: { type: String, default: null },
    /** GitHub URL, for pull requests (they have no page here). */
    url: { type: String, default: null },
  },
  { _id: false },
);

/** Something that happened in a project. Kept for 180 days. */
const activitySchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    kind: { type: String, enum: ACTIVITY_KINDS, required: true },
    actor: { type: actorSchema, default: null },
    subject: { type: subjectSchema, required: true },
    detail: { type: String, default: null },
    at: { type: Date, required: true },
  },
  { collection: "activity" },
);
activitySchema.index({ projectId: 1, at: -1 });
activitySchema.index({ at: -1 });
activitySchema.index({ "subject.key": 1, at: -1 });
activitySchema.index({ at: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60, name: "activity_ttl" });

export type ActivityDoc = InferSchemaType<typeof activitySchema>;
export const getActivityModel = modelGetter<ActivityDoc>("Activity", activitySchema as Schema<ActivityDoc>);

/** One person told about one activity. Kept for 90 days. */
const notificationSchema = new Schema(
  {
    recipientGithubId: { type: Number, required: true },
    activityId: { type: Schema.Types.ObjectId, ref: "Activity", required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    reason: { type: String, enum: NOTIFICATION_REASONS, required: true },
    readAt: { type: Date, default: null },
    at: { type: Date, required: true },
  },
  { collection: "notifications" },
);
notificationSchema.index({ recipientGithubId: 1, activityId: 1 }, { unique: true });
notificationSchema.index({ recipientGithubId: 1, readAt: 1, at: -1 });
notificationSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60, name: "notifications_ttl" });

export type NotificationDoc = InferSchemaType<typeof notificationSchema>;
export const getNotificationModel = modelGetter<NotificationDoc>("Notification", notificationSchema as Schema<NotificationDoc>);
