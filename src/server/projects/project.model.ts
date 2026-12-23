import { Schema, type InferSchemaType } from "mongoose";
import { auditFields, modelGetter } from "@/server/db/model";

const projectSchema = new Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    description: { type: String, default: "" },
    archivedAt: { type: Date, default: null },
    ...auditFields,
  },
  { collection: "projects", timestamps: true },
);

export type ProjectDoc = InferSchemaType<typeof projectSchema>;
export const getProjectModel = modelGetter<ProjectDoc>("Project", projectSchema as Schema<ProjectDoc>);

/**
 * A GitHub repo the app can see. A repo belongs to at most one project
 * (so an issue never shows on two boards).
 */
const repoSchema = new Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    owner: { type: String, required: true },
    name: { type: String, required: true },
    fullName: { type: String, required: true },
    isPrivate: { type: Boolean, default: true },
    htmlUrl: { type: String, required: true },
    defaultBranch: { type: String, default: "main" },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", default: null, index: true },
    labelsReadyAt: { type: Date, default: null },
    syncState: { type: String, enum: ["not_started", "importing", "ok", "failed"], default: "not_started" },
    lastSyncedAt: { type: Date, default: null },
    lastWebhookAt: { type: Date, default: null },
    ...auditFields,
  },
  { collection: "repos", timestamps: true },
);
repoSchema.index({ fullName: 1 });

export type RepoDoc = InferSchemaType<typeof repoSchema>;
export const getRepoModel = modelGetter<RepoDoc>("Repo", repoSchema as Schema<RepoDoc>);
