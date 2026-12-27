import { Schema, type InferSchemaType } from "mongoose";
import { auditFields, modelGetter } from "@/server/db/model";

/**
 * A wiki page. `content` is the current Tiptap JSON (kept here so reading a page is one query);
 * every save also writes an unchanging row to wiki_page_versions.
 * The edit lock lives on the page: valid while lockExpiresAt is in the future.
 */
const pageSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    parentId: { type: Schema.Types.ObjectId, ref: "WikiPage", default: null },
    title: { type: String, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    /** Plain text of the content, for search. Filled on save; older pages are filled by the first search. */
    searchText: { type: String },
    currentVersion: { type: Number, required: true, default: 1 },
    lastEditedBy: { type: String, required: true },
    lastEditedByLogin: { type: String, required: true },
    lastEditedAt: { type: Date, required: true },
    lockedBy: { type: String, default: null },
    lockedByLogin: { type: String, default: null },
    lockExpiresAt: { type: Date, default: null },
    lockToken: { type: String, default: null },
    deletedAt: { type: Date, default: null },
    ...auditFields,
  },
  { collection: "wiki_pages", timestamps: true, minimize: false },
);
pageSchema.index({ projectId: 1, deletedAt: 1, parentId: 1, title: 1 });

export type WikiPageDoc = InferSchemaType<typeof pageSchema>;
export const getWikiPageModel = modelGetter<WikiPageDoc>("WikiPage", pageSchema as Schema<WikiPageDoc>);

const versionSchema = new Schema(
  {
    pageId: { type: Schema.Types.ObjectId, ref: "WikiPage", required: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    version: { type: Number, required: true },
    title: { type: String, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    note: { type: String, default: "" },
    savedBy: { type: String, required: true },
    savedByLogin: { type: String, required: true },
    savedAt: { type: Date, required: true },
  },
  { collection: "wiki_page_versions", minimize: false },
);
versionSchema.index({ pageId: 1, version: -1 }, { unique: true });

export type WikiPageVersionDoc = InferSchemaType<typeof versionSchema>;
export const getWikiPageVersionModel = modelGetter<WikiPageVersionDoc>("WikiPageVersion", versionSchema as Schema<WikiPageVersionDoc>);
