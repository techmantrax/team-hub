import { beforeEach, describe, expect, it } from "vitest";
import { getDocumentModel, getDocumentVersionModel } from "@/server/docs/document.model";
import {
  checkUploadRequest,
  getDocument,
  getVersionForDownload,
  listDocuments,
  recordUpload,
  setDocumentDeleted,
  updateDocumentDetails,
} from "@/server/docs/documents.service";
import { storagePathFor } from "@/server/docs/file-rules";
import type { FileStorage } from "@/server/docs/storage";
import { AppError } from "@/server/http/errors";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel } from "@/server/projects/project.model";
import { createProject, type Project } from "@/server/projects/projects.service";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

class MemoryStorage implements FileStorage {
  kind = "local" as const;
  files = new Map<string, { size: number; contentType: string }>();
  async head(pathname: string) {
    return this.files.get(pathname) ?? null;
  }
  async read() {
    return null;
  }
}

let admin: Person;
let member: Person;
let project: Project;
let storage: MemoryStorage;
let seq = 0;

beforeEach(async () => {
  await (await getPersonModel()).deleteMany({});
  await (await getProjectModel()).deleteMany({});
  await (await getDocumentModel()).deleteMany({});
  await (await getDocumentVersionModel()).deleteMany({});
  admin = await recordSignIn({ githubId: 1, login: "boss", name: null, avatarUrl: null, authUserId: "a1", isBootstrapAdmin: true });
  member = await recordSignIn({ githubId: 2, login: "dev1", name: null, avatarUrl: null, authUserId: "a2", isBootstrapAdmin: false });
  project = await createProject(admin, { name: "Website" });
  storage = new MemoryStorage();
});

function stored(fileName = "plan.pdf", size = 1000, contentType = "application/pdf"): string {
  const pathname = storagePathFor(project.id, `upload-${String(++seq).padStart(4, "0")}`, fileName);
  storage.files.set(pathname, { size, contentType });
  return pathname;
}

async function codeOf(promise: Promise<unknown>): Promise<[number, string] | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return [error.status, error.code];
    throw error;
  }
  return undefined;
}

describe("uploads and versions", () => {
  it("creates a document as v1, then each re-upload is the next version on the timeline", async () => {
    const first = await recordUpload(member, storage, project.id, { title: "Project plan", storagePath: stored(), fileName: "plan.pdf" });
    expect(first.version).toBe(1);
    const second = await recordUpload(admin, storage, project.id, {
      documentId: first.documentId,
      note: "Added Q3 budget",
      storagePath: stored("plan-v2.pdf", 2000),
      fileName: "plan v2.pdf",
    });
    expect(second).toEqual({ documentId: first.documentId, version: 2 });

    const doc = await getDocument(member, project.id, first.documentId);
    expect(doc.versions.map((v) => [v.version, v.uploadedByLogin, v.note, v.size])).toEqual([
      [2, "boss", "Added Q3 budget", 2000],
      [1, "dev1", "", 1000],
    ]);
    expect(doc.current?.version).toBe(2);
    expect((await listDocuments(member, project.id))[0]).toMatchObject({ title: "Project plan", versionCount: 2 });
  });

  it("gives parallel uploads different version numbers", async () => {
    const { documentId } = await recordUpload(member, storage, project.id, { title: "Plan", storagePath: stored(), fileName: "a.pdf" });
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => recordUpload(member, storage, project.id, { documentId, storagePath: stored(), fileName: "b.pdf" })),
    );
    expect(results.map((r) => r.version).sort()).toEqual([2, 3, 4, 5]);
  });

  it("trusts storage, not the browser: missing file, wrong type, too big", async () => {
    const missing = storagePathFor(project.id, "upload-missing", "x.pdf");
    expect(await codeOf(recordUpload(member, storage, project.id, { title: "x", storagePath: missing, fileName: "x.pdf" }))).toEqual([
      400,
      "UPLOAD_MISSING",
    ]);
    const html = stored("page.pdf", 10, "text/html");
    expect(await codeOf(recordUpload(member, storage, project.id, { title: "x", storagePath: html, fileName: "page.pdf" }))).toEqual([
      415,
      "TYPE_NOT_ALLOWED",
    ]);
    const huge = stored("big.pdf", 51 * 1024 * 1024);
    expect(await codeOf(recordUpload(member, storage, project.id, { title: "x", storagePath: huge, fileName: "big.pdf" }))).toEqual([
      413,
      "FILE_TOO_LARGE",
    ]);
  });

  it("refuses a path from another project, a repeat of the same upload, and a missing title", async () => {
    const other = await createProject(admin, { name: "Other" });
    const foreign = storagePathFor(other.id, "upload-abcdefgh", "x.pdf");
    storage.files.set(foreign, { size: 1, contentType: "application/pdf" });
    expect(await codeOf(recordUpload(member, storage, project.id, { title: "x", storagePath: foreign, fileName: "x.pdf" }))).toEqual([
      400,
      "BAD_PATH",
    ]);

    const path = stored();
    await recordUpload(member, storage, project.id, { title: "Plan", storagePath: path, fileName: "plan.pdf" });
    expect(await codeOf(recordUpload(member, storage, project.id, { title: "Plan", storagePath: path, fileName: "plan.pdf" }))).toEqual([
      409,
      "ALREADY_RECORDED",
    ]);
    await expect(recordUpload(member, storage, project.id, { title: " ", storagePath: stored(), fileName: "p.pdf" })).rejects.toMatchObject({
      status: 400,
      field: "title",
    });
  });

  it("checks upload requests before any bytes are sent", () => {
    expect(() => checkUploadRequest(project.id, storagePathFor(project.id, "upload-0001", "x.exe"), "application/x-msdownload")).toThrow(
      AppError,
    );
    expect(() => checkUploadRequest(project.id, storagePathFor(project.id, "upload-0001", "x.pdf"), "application/pdf", 10)).not.toThrow();
  });
});

describe("details, trash and downloads", () => {
  it("lets members rename, only admins trash/restore, and hides trashed documents from members", async () => {
    const { documentId } = await recordUpload(member, storage, project.id, { title: "Plan", storagePath: stored(), fileName: "a.pdf" });
    await updateDocumentDetails(member, project.id, documentId, { title: "Project plan", description: "Scope" });
    expect(await codeOf(setDocumentDeleted(member, project.id, documentId, true))).toEqual([403, "FORBIDDEN"]);

    await setDocumentDeleted(admin, project.id, documentId, true);
    expect(await listDocuments(member, project.id)).toHaveLength(0);
    expect(await codeOf(getDocument(member, project.id, documentId))).toEqual([404, "NOT_FOUND"]);
    expect(await codeOf(listDocuments(member, project.id, { trash: true }))).toEqual([403, "FORBIDDEN"]);
    expect((await listDocuments(admin, project.id, { trash: true }))[0].title).toBe("Project plan");

    await setDocumentDeleted(admin, project.id, documentId, false);
    expect(await listDocuments(member, project.id)).toHaveLength(1);
  });

  it("serves a version only while its document is visible", async () => {
    const { documentId } = await recordUpload(member, storage, project.id, { title: "Plan", storagePath: stored(), fileName: "a.pdf" });
    const [version] = (await getDocument(member, project.id, documentId)).versions;
    expect((await getVersionForDownload(member, version.id)).fileName).toBe("a.pdf");
    await setDocumentDeleted(admin, project.id, documentId, true);
    expect(await codeOf(getVersionForDownload(member, version.id))).toEqual([404, "NOT_FOUND"]);
    expect((await getVersionForDownload(admin, version.id)).version).toBe(1);
    expect(await codeOf(getVersionForDownload(member, "nope"))).toEqual([404, "NOT_FOUND"]);
  });
});
