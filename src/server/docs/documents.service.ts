import { actorFromPerson, recordActivity } from "@/server/activity/activity.service";
import { isValidObjectId, Types } from "mongoose";
import { z } from "zod";
import {
  getDocumentModel,
  getDocumentVersionModel,
  type DocumentDoc,
  type DocumentVersionDoc,
} from "@/server/docs/document.model";
import { MAX_FILE_BYTES, isAllowedType, normaliseContentType, parseStoragePath } from "@/server/docs/file-rules";
import type { FileStorage } from "@/server/docs/storage";
import { AppError } from "@/server/http/errors";
import { logger, type Logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";

export type DocumentVersion = {
  id: string;
  version: number;
  fileName: string;
  contentType: string;
  size: number;
  note: string;
  uploadedByLogin: string;
  uploadedAt: Date;
};

export type DocumentSummary = {
  id: string;
  title: string;
  description: string;
  versionCount: number;
  current: DocumentVersion | null;
  deletedAt: Date | null;
};

export type DocumentDetail = DocumentSummary & { versions: DocumentVersion[] };

type WithId<T> = T & { _id: Types.ObjectId };

function toVersion(doc: WithId<DocumentVersionDoc>): DocumentVersion {
  return {
    id: doc._id.toString(),
    version: doc.version,
    fileName: doc.fileName,
    contentType: doc.contentType,
    size: doc.size,
    note: doc.note ?? "",
    uploadedByLogin: doc.uploadedByLogin,
    uploadedAt: doc.uploadedAt,
  };
}

function toSummary(doc: WithId<DocumentDoc>, current: DocumentVersion | null): DocumentSummary {
  return {
    id: doc._id.toString(),
    title: doc.title,
    description: doc.description ?? "",
    versionCount: doc.versionCount ?? 0,
    current,
    deletedAt: doc.deletedAt ?? null,
  };
}

function requireActive(actor: Person): void {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
}

function requireAdmin(actor: Person): void {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can do this.");
}

const titleSchema = z.string().trim().min(1, "Give the document a title.").max(150, "Title must be 150 characters or fewer.");
const descriptionSchema = z.string().trim().max(500, "Description must be 500 characters or fewer.");
const noteSchema = z.string().trim().max(500, "Note must be 500 characters or fewer.");

function parse<T>(schema: z.ZodType<T>, value: unknown, field: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(400, "INVALID_INPUT", result.error.issues[0].message, field);
  return result.data;
}

// ---------- reading ----------

export async function listDocuments(
  actor: Person,
  projectId: string,
  options: { trash?: boolean } = {},
): Promise<DocumentSummary[]> {
  requireActive(actor);
  if (options.trash) requireAdmin(actor);
  const Documents = await getDocumentModel();
  const Versions = await getDocumentVersionModel();
  const docs = await Documents.find({ projectId, deletedAt: options.trash ? { $ne: null } : null })
    .sort({ lastUploadedAt: -1 })
    .lean();
  const currentIds = docs.map((d) => d.currentVersionId).filter((id): id is Types.ObjectId => Boolean(id));
  const versions = await Versions.find({ _id: { $in: currentIds } }).lean();
  const byId = new Map(versions.map((v) => [v._id.toString(), toVersion(v as WithId<DocumentVersionDoc>)]));
  return docs.map((d) =>
    toSummary(d as WithId<DocumentDoc>, d.currentVersionId ? (byId.get(d.currentVersionId.toString()) ?? null) : null),
  );
}

export async function getDocument(actor: Person, projectId: string, documentId: string): Promise<DocumentDetail> {
  requireActive(actor);
  const Documents = await getDocumentModel();
  const doc = isValidObjectId(documentId) ? await Documents.findOne({ _id: documentId, projectId }).lean() : null;
  if (!doc || (doc.deletedAt && actor.role !== "admin")) throw new AppError(404, "NOT_FOUND", "Document not found.");
  const Versions = await getDocumentVersionModel();
  const versions = (await Versions.find({ documentId: doc._id }).sort({ version: -1 }).lean()).map((v) =>
    toVersion(v as WithId<DocumentVersionDoc>),
  );
  return { ...toSummary(doc as WithId<DocumentDoc>, versions[0] ?? null), versions };
}

/** For the download route: the version, as long as its document is visible to this person. */
export async function getVersionForDownload(
  actor: Person,
  versionId: string,
): Promise<DocumentVersion & { storagePath: string; storage: "vercel-blob" | "local" }> {
  requireActive(actor);
  const Versions = await getDocumentVersionModel();
  const version = isValidObjectId(versionId) ? await Versions.findById(versionId).lean() : null;
  if (!version) throw new AppError(404, "NOT_FOUND", "File not found.");
  const Documents = await getDocumentModel();
  const doc = await Documents.findById(version.documentId, { deletedAt: 1 }).lean();
  if (!doc || (doc.deletedAt && actor.role !== "admin")) throw new AppError(404, "NOT_FOUND", "File not found.");
  return {
    ...toVersion(version as WithId<DocumentVersionDoc>),
    storagePath: version.storagePath,
    storage: version.storage as "vercel-blob" | "local",
  };
}

// ---------- uploading ----------

/** Checks an upload request before the browser sends any bytes (also used for the Blob client token). */
export function checkUploadRequest(projectId: string, pathname: string, contentType: string | null, size?: number): void {
  const parsed = parseStoragePath(pathname);
  if (!parsed || parsed.projectId !== projectId)
    throw new AppError(400, "BAD_PATH", "Upload path is not valid for this project.");
  if (contentType !== null && !isAllowedType(contentType)) {
    throw new AppError(
      415,
      "TYPE_NOT_ALLOWED",
      "This file type is not allowed. Use PDF, Office, text, CSV, images or zip.",
      "file",
    );
  }
  if (size !== undefined && size > MAX_FILE_BYTES) {
    throw new AppError(413, "FILE_TOO_LARGE", "Files can be at most 50 MB.", "file");
  }
}

/**
 * Records an upload that has already landed in storage: a new document (when `documentId`
 * is empty) or the next version of an existing one. The file itself is checked again here,
 * using what storage reports, not what the browser claimed.
 */
export async function recordUpload(
  actor: Person,
  storage: FileStorage,
  projectId: string,
  input: {
    documentId?: string | null;
    title?: unknown;
    description?: unknown;
    note?: unknown;
    storagePath: string;
    fileName: string;
  },
  log: Logger = logger,
): Promise<{ documentId: string; version: number }> {
  requireActive(actor);
  const note = parse(noteSchema, input.note ?? "", "note");
  checkUploadRequest(projectId, input.storagePath, null);

  const file = await storage.head(input.storagePath);
  if (!file) throw new AppError(400, "UPLOAD_MISSING", "The file did not arrive. Please upload it again.", "file");
  checkUploadRequest(projectId, input.storagePath, file.contentType, file.size);

  const Documents = await getDocumentModel();
  const Versions = await getDocumentVersionModel();
  if (await Versions.exists({ storagePath: input.storagePath })) {
    throw new AppError(409, "ALREADY_RECORDED", "This upload was already saved.");
  }

  let documentId: Types.ObjectId;
  let documentTitle: string;
  if (input.documentId) {
    const existing = isValidObjectId(input.documentId)
      ? await Documents.findOne({ _id: input.documentId, projectId, deletedAt: null }, { _id: 1, title: 1 }).lean()
      : null;
    if (!existing) throw new AppError(404, "NOT_FOUND", "Document not found.");
    documentId = existing._id;
    documentTitle = existing.title;
  } else {
    const title = parse(titleSchema, input.title, "title");
    const description = parse(descriptionSchema, input.description ?? "", "description");
    const created = await Documents.create({ projectId, title, description, createdBy: actor.id, updatedBy: actor.id });
    documentId = created._id;
    documentTitle = title;
  }

  // Atomic counter: two uploads at the same moment get different version numbers.
  const counter = await Documents.findOneAndUpdate(
    { _id: documentId },
    { $inc: { versionCount: 1 } },
    { returnDocument: "after", lean: true, projection: { versionCount: 1 } },
  );
  const version = counter!.versionCount;
  const now = new Date();
  const created = await Versions.create({
    documentId,
    projectId,
    version,
    fileName: input.fileName.slice(0, 200) || "file",
    contentType: normaliseContentType(file.contentType),
    size: file.size,
    storage: storage.kind,
    storagePath: input.storagePath,
    note,
    uploadedBy: actor.id,
    uploadedByLogin: actor.login,
    uploadedAt: now,
  });

  // Only move "current" forward (a slower, older upload must not replace a newer one).
  await Documents.updateOne(
    { _id: documentId, $or: [{ lastUploadedAt: null }, { lastUploadedAt: { $lte: now } }] },
    { $set: { currentVersionId: created._id, lastUploadedAt: now, updatedBy: actor.id } },
  );
  log.info(
    { event: "document_version_uploaded", actor_id: actor.id, document_id: documentId.toString(), version },
    "document uploaded",
  );
  await recordActivity(
    {
      projectId,
      kind: "document_uploaded",
      actor: actorFromPerson(actor),
      subject: { type: "document", key: `document:${documentId.toString()}`, id: documentId.toString(), title: documentTitle },
      detail: `v${version}`,
    },
    log,
  );
  return { documentId: documentId.toString(), version };
}

// ---------- editing ----------

export async function updateDocumentDetails(
  actor: Person,
  projectId: string,
  documentId: string,
  input: { title: unknown; description: unknown },
): Promise<void> {
  requireActive(actor);
  const title = parse(titleSchema, input.title, "title");
  const description = parse(descriptionSchema, input.description ?? "", "description");
  const Documents = await getDocumentModel();
  const result = isValidObjectId(documentId)
    ? await Documents.updateOne(
        { _id: documentId, projectId, deletedAt: null },
        { $set: { title, description, updatedBy: actor.id } },
      )
    : { matchedCount: 0 };
  if (result.matchedCount === 0) throw new AppError(404, "NOT_FOUND", "Document not found.");
}

/** Moves a document to the trash (admins only). Its files and versions are kept so it can be restored. */
export async function setDocumentDeleted(
  actor: Person,
  projectId: string,
  documentId: string,
  deleted: boolean,
  log: Logger = logger,
): Promise<void> {
  requireAdmin(actor);
  const Documents = await getDocumentModel();
  const result = isValidObjectId(documentId)
    ? await Documents.updateOne(
        { _id: documentId, projectId },
        {
          $set: deleted
            ? { deletedAt: new Date(), deletedBy: actor.id, updatedBy: actor.id }
            : { deletedAt: null, deletedBy: null, updatedBy: actor.id },
        },
      )
    : { matchedCount: 0 };
  if (result.matchedCount === 0) throw new AppError(404, "NOT_FOUND", "Document not found.");
  log.info(
    { event: deleted ? "document_trashed" : "document_restored", actor_id: actor.id, document_id: documentId },
    "document trash change",
  );
}
