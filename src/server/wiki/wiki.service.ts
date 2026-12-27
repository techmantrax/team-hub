import { actorFromPerson, recordActivity } from "@/server/activity/activity.service";
import { randomUUID } from "node:crypto";
import { isValidObjectId, Types } from "mongoose";
import { z } from "zod";
import { EMPTY_PAGE, type WikiContent } from "@/lib/wiki-extensions";
import { AppError } from "@/server/http/errors";
import { logger, type Logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";
import { validateContent, wikiSearchText } from "@/server/wiki/content";
import { getWikiPageModel, getWikiPageVersionModel, type WikiPageDoc } from "@/server/wiki/wiki.model";

/** How long an edit lock lasts without a heartbeat. The editor renews it every minute. */
export const LOCK_MINUTES = 5;

export type TreeNode = { id: string; parentId: string | null; title: string; children: TreeNode[] };

export type WikiPage = {
  id: string;
  projectId: string;
  parentId: string | null;
  title: string;
  content: WikiContent;
  currentVersion: number;
  lastEditedByLogin: string;
  lastEditedAt: Date;
  lock: { personId: string; login: string; expiresAt: Date } | null;
  hasChildren: boolean;
};

export type WikiVersionSummary = { version: number; title: string; note: string; savedByLogin: string; savedAt: Date };

type StoredPage = WikiPageDoc & { _id: Types.ObjectId };

function requireActive(actor: Person): void {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
}

const titleSchema = z.string().trim().min(1, "Give the page a title.").max(150, "Title must be 150 characters or fewer.");

function parseTitle(value: unknown): string {
  const result = titleSchema.safeParse(value);
  if (!result.success) throw new AppError(400, "INVALID_INPUT", result.error.issues[0].message, "title");
  return result.data;
}

function activeLock(doc: StoredPage, now = new Date()) {
  return doc.lockedBy && doc.lockExpiresAt && doc.lockExpiresAt > now
    ? { personId: doc.lockedBy, login: doc.lockedByLogin ?? "someone", expiresAt: doc.lockExpiresAt }
    : null;
}

function toPage(doc: StoredPage, hasChildren: boolean): WikiPage {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    parentId: doc.parentId ? doc.parentId.toString() : null,
    title: doc.title,
    content: doc.content as WikiContent,
    currentVersion: doc.currentVersion,
    lastEditedByLogin: doc.lastEditedByLogin,
    lastEditedAt: doc.lastEditedAt,
    lock: activeLock(doc),
    hasChildren,
  };
}

async function loadPage(projectId: string, pageId: string): Promise<StoredPage> {
  const Pages = await getWikiPageModel();
  const doc = isValidObjectId(pageId) ? await Pages.findOne({ _id: pageId, projectId, deletedAt: null }).lean() : null;
  if (!doc) throw new AppError(404, "NOT_FOUND", "Page not found.");
  return doc as StoredPage;
}

// ---------- reading ----------

/** The page tree, siblings sorted by title. Pages whose parent is gone are shown at the top level. */
export async function getTree(actor: Person, projectId: string): Promise<TreeNode[]> {
  requireActive(actor);
  const Pages = await getWikiPageModel();
  const docs = await Pages.find({ projectId, deletedAt: null }, { title: 1, parentId: 1 }).sort({ title: 1 }).lean();
  const nodes = new Map<string, TreeNode>(
    docs.map((d) => [
      d._id.toString(),
      { id: d._id.toString(), parentId: d.parentId ? d.parentId.toString() : null, title: d.title, children: [] },
    ]),
  );
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function getPage(actor: Person, projectId: string, pageId: string): Promise<WikiPage> {
  requireActive(actor);
  const doc = await loadPage(projectId, pageId);
  const Pages = await getWikiPageModel();
  const hasChildren = Boolean(await Pages.exists({ parentId: doc._id, deletedAt: null }));
  return toPage(doc, hasChildren);
}

export async function listVersions(actor: Person, projectId: string, pageId: string): Promise<WikiVersionSummary[]> {
  requireActive(actor);
  const page = await loadPage(projectId, pageId);
  const Versions = await getWikiPageVersionModel();
  const docs = await Versions.find({ pageId: page._id }, { content: 0 }).sort({ version: -1 }).lean();
  return docs.map((v) => ({
    version: v.version,
    title: v.title,
    note: v.note ?? "",
    savedByLogin: v.savedByLogin,
    savedAt: v.savedAt,
  }));
}

export async function getVersion(
  actor: Person,
  projectId: string,
  pageId: string,
  version: number,
): Promise<WikiVersionSummary & { content: WikiContent }> {
  requireActive(actor);
  const page = await loadPage(projectId, pageId);
  const Versions = await getWikiPageVersionModel();
  const doc = Number.isInteger(version) ? await Versions.findOne({ pageId: page._id, version }).lean() : null;
  if (!doc) throw new AppError(404, "NOT_FOUND", "Version not found.");
  return {
    version: doc.version,
    title: doc.title,
    note: doc.note ?? "",
    savedByLogin: doc.savedByLogin,
    savedAt: doc.savedAt,
    content: doc.content as WikiContent,
  };
}

// ---------- creating ----------

export async function createPage(
  actor: Person,
  projectId: string,
  input: { title: unknown; parentId?: string | null },
  log: Logger = logger,
): Promise<string> {
  requireActive(actor);
  const title = parseTitle(input.title);
  const Pages = await getWikiPageModel();
  let parentId: Types.ObjectId | null = null;
  if (input.parentId) {
    const parent = await loadPage(projectId, input.parentId);
    parentId = parent._id;
  }
  const now = new Date();
  const page = await Pages.create({
    projectId,
    parentId,
    title,
    content: EMPTY_PAGE,
    searchText: "",
    currentVersion: 1,
    lastEditedBy: actor.id,
    lastEditedByLogin: actor.login,
    lastEditedAt: now,
    createdBy: actor.id,
    updatedBy: actor.id,
  });
  const Versions = await getWikiPageVersionModel();
  await Versions.create({
    pageId: page._id,
    projectId,
    version: 1,
    title,
    content: EMPTY_PAGE,
    note: "Created",
    savedBy: actor.id,
    savedByLogin: actor.login,
    savedAt: now,
  });
  log.info({ event: "wiki_page_created", actor_id: actor.id, page_id: page._id.toString() }, "wiki page created");
  const id = page._id.toString();
  await recordActivity({ projectId, kind: "wiki_created", actor: actorFromPerson(actor), subject: { type: "wiki", key: `wiki:${id}`, id, title } }, log);
  return id;
}

// ---------- the edit lock ----------

/**
 * Takes (or renews) the edit lock. Succeeds if nobody holds it, it has expired, or the
 * caller already holds it. Atomic, so two people pressing Edit at once can't both win.
 */
export async function acquireLock(
  actor: Person,
  projectId: string,
  pageId: string,
  now = new Date(),
): Promise<{ expiresAt: Date; token: string }> {
  requireActive(actor);
  const page = await loadPage(projectId, pageId);
  const Pages = await getWikiPageModel();
  const expiresAt = new Date(now.getTime() + LOCK_MINUTES * 60 * 1000);
  // A fresh token per editor session: a late "release" from an older session can't drop this one.
  const token = randomUUID();
  const taken = await Pages.findOneAndUpdate(
    {
      _id: page._id,
      deletedAt: null,
      $or: [{ lockedBy: null }, { lockExpiresAt: { $lte: now } }, { lockedBy: actor.id }],
    },
    { $set: { lockedBy: actor.id, lockedByLogin: actor.login, lockExpiresAt: expiresAt, lockToken: token } },
    { returnDocument: "after", lean: true },
  );
  if (!taken) {
    const holder = activeLock((await Pages.findById(page._id).lean()) as StoredPage, now);
    throw new AppError(409, "PAGE_LOCKED", `${holder?.login ?? "Someone"} is editing this page. Try again in a few minutes.`);
  }
  return { expiresAt, token };
}

/** Releases the lock, but only for the editor session that holds it (matching token). */
export async function releaseLock(actor: Person, projectId: string, pageId: string, token: string): Promise<void> {
  requireActive(actor);
  const page = await loadPage(projectId, pageId);
  const Pages = await getWikiPageModel();
  await Pages.updateOne(
    { _id: page._id, lockedBy: actor.id, lockToken: token },
    { $set: { lockedBy: null, lockedByLogin: null, lockExpiresAt: null, lockToken: null } },
  );
}

/** Admins can clear a lock someone left behind (e.g. a closed laptop) instead of waiting for it to expire. */
export async function breakLock(actor: Person, projectId: string, pageId: string, log: Logger = logger): Promise<void> {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can do this.");
  const page = await loadPage(projectId, pageId);
  const Pages = await getWikiPageModel();
  await Pages.updateOne({ _id: page._id }, { $set: { lockedBy: null, lockedByLogin: null, lockExpiresAt: null, lockToken: null } });
  log.warn({ event: "wiki_lock_broken", actor_id: actor.id, page_id: pageId, holder: page.lockedByLogin }, "wiki lock broken");
}

// ---------- saving ----------

/**
 * Saves a new version. The caller must hold the lock, and `baseVersion` must still be
 * the current version (it can only differ if their lock ran out and someone else saved).
 */
export async function savePage(
  actor: Person,
  projectId: string,
  pageId: string,
  input: { title: unknown; content: unknown; baseVersion: number; note?: string },
  log: Logger = logger,
  now = new Date(),
): Promise<{ version: number }> {
  requireActive(actor);
  const title = parseTitle(input.title);
  const content = validateContent(input.content);
  const page = await loadPage(projectId, pageId);
  const lock = activeLock(page, now);
  if (!lock || lock.personId !== actor.id) {
    throw new AppError(
      409,
      "LOCK_LOST",
      lock
        ? `${lock.login} is editing this page now. Copy your changes before leaving.`
        : "Your edit session ran out. Click Edit again.",
    );
  }
  return writeVersion(actor, page, { title, content, baseVersion: input.baseVersion, note: input.note ?? "" }, log, now, true);
}

/** Makes an old version the newest one (a new version with the old content; history is never rewritten). */
export async function restoreVersion(
  actor: Person,
  projectId: string,
  pageId: string,
  version: number,
  log: Logger = logger,
  now = new Date(),
): Promise<{ version: number }> {
  requireActive(actor);
  const page = await loadPage(projectId, pageId);
  const lock = activeLock(page, now);
  if (lock && lock.personId !== actor.id) {
    throw new AppError(409, "PAGE_LOCKED", `${lock.login} is editing this page. Try again when they are done.`);
  }
  const old = await getVersion(actor, projectId, pageId, version);
  return writeVersion(
    actor,
    page,
    { title: old.title, content: old.content, baseVersion: page.currentVersion, note: `Restored from version ${version}` },
    log,
    now,
    false,
  );
}

async function writeVersion(
  actor: Person,
  page: StoredPage,
  input: { title: string; content: WikiContent; baseVersion: number; note: string },
  log: Logger,
  now: Date,
  keepLock: boolean,
): Promise<{ version: number }> {
  const Pages = await getWikiPageModel();
  const next = input.baseVersion + 1;
  // Compare-and-set on currentVersion: if anyone saved since baseVersion, nothing is written.
  const updated = await Pages.findOneAndUpdate(
    { _id: page._id, currentVersion: input.baseVersion, deletedAt: null },
    {
      $set: {
        title: input.title,
        content: input.content,
        searchText: wikiSearchText(input.content),
        currentVersion: next,
        lastEditedBy: actor.id,
        lastEditedByLogin: actor.login,
        lastEditedAt: now,
        updatedBy: actor.id,
        ...(keepLock ? { lockExpiresAt: new Date(now.getTime() + LOCK_MINUTES * 60 * 1000) } : {}),
      },
    },
    { returnDocument: "after", lean: true },
  );
  if (!updated) {
    throw new AppError(
      409,
      "VERSION_CONFLICT",
      "Someone saved this page after you started. Copy your changes, reload and edit again.",
    );
  }
  const Versions = await getWikiPageVersionModel();
  await Versions.create({
    pageId: page._id,
    projectId: page.projectId,
    version: next,
    title: input.title,
    content: input.content,
    note: input.note.slice(0, 200),
    savedBy: actor.id,
    savedByLogin: actor.login,
    savedAt: now,
  });
  log.info({ event: "wiki_page_saved", actor_id: actor.id, page_id: page._id.toString(), version: next }, "wiki page saved");
  const id = page._id.toString();
  await recordActivity(
    {
      projectId: page.projectId,
      kind: "wiki_edited",
      actor: actorFromPerson(actor),
      subject: { type: "wiki", key: `wiki:${id}`, id, title: input.title },
      detail: `v${next}`,
    },
    log,
  );
  return { version: next };
}

// ---------- deleting ----------

/** Moves a page to the trash. Pages with sub-pages must be emptied first, so nothing is orphaned by accident. */
export async function deletePage(actor: Person, projectId: string, pageId: string, log: Logger = logger): Promise<void> {
  requireActive(actor);
  const page = await loadPage(projectId, pageId);
  const Pages = await getWikiPageModel();
  if (await Pages.exists({ parentId: page._id, deletedAt: null })) {
    throw new AppError(409, "HAS_CHILDREN", "Move or delete its sub-pages first.");
  }
  const lock = activeLock(page);
  if (lock && lock.personId !== actor.id) throw new AppError(409, "PAGE_LOCKED", `${lock.login} is editing this page.`);
  await Pages.updateOne(
    { _id: page._id },
    { $set: { deletedAt: new Date(), updatedBy: actor.id, lockedBy: null, lockExpiresAt: null } },
  );
  log.info({ event: "wiki_page_deleted", actor_id: actor.id, page_id: pageId }, "wiki page deleted");
}

export async function listDeletedPages(
  actor: Person,
  projectId: string,
): Promise<Array<{ id: string; title: string; deletedAt: Date }>> {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can see the trash.");
  const Pages = await getWikiPageModel();
  const docs = await Pages.find({ projectId, deletedAt: { $ne: null } }, { title: 1, deletedAt: 1 })
    .sort({ deletedAt: -1 })
    .lean();
  return docs.map((d) => ({ id: d._id.toString(), title: d.title, deletedAt: d.deletedAt as Date }));
}

export async function restorePage(actor: Person, projectId: string, pageId: string): Promise<void> {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can restore pages.");
  const Pages = await getWikiPageModel();
  const page = isValidObjectId(pageId) ? await Pages.findOne({ _id: pageId, projectId, deletedAt: { $ne: null } }).lean() : null;
  if (!page) throw new AppError(404, "NOT_FOUND", "Page not found in the trash.");
  // If its parent is gone, it comes back at the top level.
  const parentAlive = page.parentId ? await Pages.exists({ _id: page.parentId, deletedAt: null }) : null;
  await Pages.updateOne(
    { _id: page._id },
    { $set: { deletedAt: null, updatedBy: actor.id, ...(page.parentId && !parentAlive ? { parentId: null } : {}) } },
  );
}
