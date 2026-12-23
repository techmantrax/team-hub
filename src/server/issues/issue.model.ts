import { Schema, type InferSchemaType } from "mongoose";
import { modelGetter } from "@/server/db/model";
import { COLUMNS } from "@/server/issues/status";

const personRef = new Schema(
  { githubId: { type: Number, required: true }, login: { type: String, required: true }, avatarUrl: { type: String, default: null } },
  { _id: false },
);

/**
 * A GitHub issue as last seen. GitHub is where the issue lives; this is the copy the
 * board reads. `githubUpdatedAt` decides which change wins (newer always wins).
 */
const issueSchema = new Schema(
  {
    repoId: { type: Schema.Types.ObjectId, ref: "Repo", required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null },
    githubId: { type: Number, required: true, unique: true },
    nodeId: { type: String, required: true },
    number: { type: Number, required: true },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    state: { type: String, enum: ["open", "closed"], required: true },
    stateReason: { type: String, default: null },
    column: { type: String, enum: COLUMNS, required: true },
    labels: { type: [{ name: String, color: String, _id: false }], default: [] },
    assignees: { type: [personRef], default: [] },
    author: { type: personRef, default: null },
    htmlUrl: { type: String, required: true },
    commentsCount: { type: Number, default: 0 },
    milestone: { type: new Schema({ number: Number, title: String }, { _id: false }), default: null },
    githubCreatedAt: { type: Date, required: true },
    githubUpdatedAt: { type: Date, required: true },
    closedAt: { type: Date, default: null },
    syncedAt: { type: Date, required: true },
  },
  { collection: "issues" },
);
issueSchema.index({ repoId: 1, number: 1 }, { unique: true });
issueSchema.index({ projectId: 1, column: 1, githubUpdatedAt: -1 });
issueSchema.index({ "assignees.githubId": 1, state: 1 });

export type IssueDoc = InferSchemaType<typeof issueSchema>;
export const getIssueModel = modelGetter<IssueDoc>("Issue", issueSchema as Schema<IssueDoc>);

const commentSchema = new Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    repoId: { type: Schema.Types.ObjectId, ref: "Repo", required: true },
    issueNumber: { type: Number, required: true },
    author: { type: personRef, default: null },
    body: { type: String, default: "" },
    htmlUrl: { type: String, required: true },
    githubCreatedAt: { type: Date, required: true },
    githubUpdatedAt: { type: Date, required: true },
    syncedAt: { type: Date, required: true },
  },
  { collection: "issue_comments" },
);
commentSchema.index({ repoId: 1, issueNumber: 1, githubCreatedAt: 1 });

export type CommentDoc = InferSchemaType<typeof commentSchema>;
export const getCommentModel = modelGetter<CommentDoc>("IssueComment", commentSchema as Schema<CommentDoc>);
