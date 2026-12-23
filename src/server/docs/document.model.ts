import { Schema, type InferSchemaType } from "mongoose";
import { auditFields, modelGetter } from "@/server/db/model";

/** A document in a project. Its file content lives in its versions. */
const documentSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    versionCount: { type: Number, default: 0 },
    currentVersionId: { type: Schema.Types.ObjectId, ref: "DocumentVersion", default: null },
    lastUploadedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String, default: null },
    ...auditFields,
  },
  { collection: "documents", timestamps: true },
);
documentSchema.index({ projectId: 1, deletedAt: 1, lastUploadedAt: -1 });

export type DocumentDoc = InferSchemaType<typeof documentSchema>;
export const getDocumentModel = modelGetter<DocumentDoc>("Document", documentSchema as Schema<DocumentDoc>);

/** One upload. Never changed after it is written: the timeline is these rows. */
const versionSchema = new Schema(
  {
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    version: { type: Number, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    storage: { type: String, enum: ["vercel-blob", "local"], required: true },
    storagePath: { type: String, required: true, unique: true },
    note: { type: String, default: "" },
    uploadedBy: { type: String, required: true },
    uploadedByLogin: { type: String, required: true },
    uploadedAt: { type: Date, required: true },
  },
  { collection: "document_versions" },
);
versionSchema.index({ documentId: 1, version: -1 }, { unique: true });

export type DocumentVersionDoc = InferSchemaType<typeof versionSchema>;
export const getDocumentVersionModel = modelGetter<DocumentVersionDoc>("DocumentVersion", versionSchema as Schema<DocumentVersionDoc>);
