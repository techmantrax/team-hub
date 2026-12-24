import { Schema, type InferSchemaType } from "mongoose";
import { modelGetter } from "@/server/db/model";

/**
 * A GitHub pull request as last seen. Read only: GitHub is where PRs are worked on.
 * `githubUpdatedAt` decides which version of the PR wins; the CI result is tracked
 * separately (`ciSha`, `ciCheckedAt`) because checks change without the PR changing.
 */
const pullSchema = new Schema(
  {
    repoId: { type: Schema.Types.ObjectId, ref: "Repo", required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null },
    githubId: { type: Number, required: true, unique: true },
    nodeId: { type: String, required: true },
    number: { type: Number, required: true },
    title: { type: String, required: true },
    htmlUrl: { type: String, required: true },
    state: { type: String, enum: ["open", "closed", "merged"], required: true },
    draft: { type: Boolean, default: false },
    author: {
      type: new Schema(
        { githubId: { type: Number, default: null }, login: String, avatarUrl: { type: String, default: null } },
        { _id: false },
      ),
      default: null,
    },
    headRef: { type: String, default: "" },
    baseRef: { type: String, default: "" },
    headSha: { type: String, default: "" },
    reviewDecision: { type: String, enum: ["approved", "changes_requested", "review_required", null], default: null },
    /** Issue numbers in this PR's own repo that it closes. Issues in other repos are left out. */
    linkedIssueNumbers: { type: [Number], default: [] },
    ci: { type: String, enum: ["success", "failure", "pending", "none"], default: "none" },
    ciSha: { type: String, default: "" },
    ciCheckedAt: { type: Date, default: null },
    githubCreatedAt: { type: Date, required: true },
    githubUpdatedAt: { type: Date, required: true },
    closedAt: { type: Date, default: null },
    mergedAt: { type: Date, default: null },
    syncedAt: { type: Date, required: true },
  },
  { collection: "pull_requests" },
);
pullSchema.index({ repoId: 1, number: 1 }, { unique: true });
pullSchema.index({ repoId: 1, headSha: 1 });
pullSchema.index({ repoId: 1, linkedIssueNumbers: 1 });
pullSchema.index({ projectId: 1, state: 1, githubUpdatedAt: -1 });

export type PullDoc = InferSchemaType<typeof pullSchema>;
export const getPullModel = modelGetter<PullDoc>("PullRequest", pullSchema as Schema<PullDoc>);
