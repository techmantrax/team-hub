import { Types } from "mongoose";
import { getDb } from "@/server/db/mongo";
import { getDocumentModel, getDocumentVersionModel } from "@/server/docs/document.model";
import { recordUpload } from "@/server/docs/documents.service";
import { storagePathFor } from "@/server/docs/file-rules";
import type { FileStorage } from "@/server/docs/storage";
import { DEMO_MEMBERS, DEMO_REPOS } from "@/server/github/demo-data";
import { DEMO_COLLECTION } from "@/server/github/demo-gateway";
import type { GitHubConnection } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { logger, type Logger } from "@/server/log/logger";
import { getPersonModel } from "@/server/people/person.model";
import { syncPeopleFromGitHub } from "@/server/people/people-sync";
import type { Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { createProject, linkRepo } from "@/server/projects/projects.service";
import { importRepo } from "@/server/sync/import";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { getWikiPageModel, getWikiPageVersionModel } from "@/server/wiki/wiki.model";
import { acquireLock, createPage, releaseLock, savePage } from "@/server/wiki/wiki.service";

/**
 * "Load demo workspace": sample projects built through the normal services, on top
 * of the demo GitHub (demo mode only, never production). Everything it creates is
 * recorded, so "Remove demo workspace" deletes exactly that and nothing else.
 */

const STATE_COLLECTION = "demo_state";
const STATE_ID = "workspace";

type DemoState = { _id: string; projectIds: string[]; createdAt: Date };

const PLAN = [
  {
    name: "Website",
    description: "Public site, sign-up flow and the API behind it.",
    repos: ["website", "website-api"],
    wiki: true,
    document: true,
  },
  {
    name: "Data platform",
    description: "Pipelines, warehouse and reporting.",
    repos: ["data-pipelines"],
    wiki: false,
    document: false,
  },
];

function requireDemoAdmin(
  actor: Person,
  connection: GitHubConnection,
): asserts connection is Extract<GitHubConnection, { connected: true }> {
  if (!actor.isActive || actor.role !== "admin")
    throw new AppError(403, "FORBIDDEN", "Only admins can load or remove demo data.");
  if (!connection.connected || !connection.demo) {
    throw new AppError(409, "NOT_DEMO_MODE", "Demo data is only available in demo mode (DEMO_MODE=true, not on production).");
  }
}

function stateCollection() {
  return getDb().collection<DemoState>(STATE_COLLECTION);
}

export async function isDemoWorkspaceLoaded(): Promise<boolean> {
  return Boolean(await stateCollection().findOne({ _id: STATE_ID }, { projection: { _id: 1 } }));
}

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string) => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const bullets = (items: string[]) => ({
  type: "bulletList",
  content: items.map((text) => ({ type: "listItem", content: [paragraph(text)] })),
});

const WIKI_PAGES = [
  {
    title: "Getting started",
    parent: null as string | null,
    content: [
      heading("Run the website locally"),
      paragraph("You need Node 24 and Docker."),
      bullets(["Clone the repo.", "Run npm install.", "Start Mongo with docker compose up -d."]),
      { type: "codeBlock", content: [{ type: "text", text: "npm run dev" }] },
    ],
  },
  {
    title: "Release checklist",
    parent: null,
    content: [
      heading("Before each release"),
      bullets([
        "All issues in Review are merged.",
        "Preview deploy checked on a phone.",
        "Changelog updated.",
        "Tag the release on GitHub.",
      ]),
    ],
  },
  {
    title: "Coding conventions",
    parent: "Getting started",
    content: [
      heading("Conventions"),
      bullets(["Conventional Commits.", "One pull request per change.", "Tests for valid, invalid and unauthorised cases."]),
    ],
  },
];

const DEMO_DOCUMENT = {
  title: "Brand guidelines",
  description: "Logo, colours and type for the public site.",
  fileName: "brand-guidelines.md",
  body: "# Brand guidelines (demo)\n\nPrimary colour: #2563EB.\nTypeface: Geist.\n",
};

export async function loadDemoWorkspace(
  actor: Person,
  connection: GitHubConnection,
  storage: FileStorage,
  log: Logger = logger,
): Promise<{ projects: number; issues: number }> {
  requireDemoAdmin(actor, connection);
  if (await isDemoWorkspaceLoaded()) throw new AppError(409, "DEMO_LOADED", "The demo workspace is already loaded.");
  const gh = connection.gateway;

  // Claim the state first, so two clicks can't load it twice.
  try {
    await stateCollection().insertOne({ _id: STATE_ID, projectIds: [], createdAt: new Date() });
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      throw new AppError(409, "DEMO_LOADED", "The demo workspace is already loaded.");
    throw error;
  }

  await syncPeopleFromGitHub(gh, { actor: actor.id, log });
  let issues = 0;
  const projectIds: string[] = [];
  for (const plan of PLAN) {
    const project = await createProject(actor, { name: plan.name, description: plan.description }, log);
    projectIds.push(project.id);
    await stateCollection().updateOne({ _id: STATE_ID }, { $set: { projectIds } });
    for (const name of plan.repos) {
      const repo = DEMO_REPOS.find((r) => r.name === name)!;
      const linked = await linkRepo(actor, project.id, repo.id, gh, log);
      const result = await importRepo(linked.id, gh, { actor: actor.id, log });
      issues += result.issues.created;
    }
    if (plan.wiki) await seedWiki(actor, project.id, log);
    if (plan.document && storage.write) await seedDocument(actor, project.id, storage, log);
  }
  log.info({ event: "demo_workspace_loaded", projects: projectIds.length, issues }, "demo workspace loaded");
  return { projects: projectIds.length, issues };
}

async function seedWiki(actor: Person, projectId: string, log: Logger) {
  const ids = new Map<string, string>();
  for (const page of WIKI_PAGES) {
    const id = await createPage(
      actor,
      projectId,
      { title: page.title, parentId: page.parent ? ids.get(page.parent) : null },
      log,
    );
    ids.set(page.title, id);
    const lock = await acquireLock(actor, projectId, id);
    await savePage(
      actor,
      projectId,
      id,
      { title: page.title, content: { type: "doc", content: page.content }, baseVersion: 1, note: "Demo content" },
      log,
    );
    await releaseLock(actor, projectId, id, lock.token);
  }
}

async function seedDocument(actor: Person, projectId: string, storage: FileStorage, log: Logger) {
  const storagePath = storagePathFor(projectId, `demo-${new Types.ObjectId().toString()}`, DEMO_DOCUMENT.fileName);
  await storage.write!(storagePath, new TextEncoder().encode(DEMO_DOCUMENT.body), "text/markdown");
  await recordUpload(
    actor,
    storage,
    projectId,
    {
      title: DEMO_DOCUMENT.title,
      description: DEMO_DOCUMENT.description,
      note: "First draft",
      storagePath,
      fileName: DEMO_DOCUMENT.fileName,
    },
    log,
  );
}

/** Deletes the demo projects and everything in them, the demo people and the demo GitHub copy. */
export async function removeDemoWorkspace(
  actor: Person,
  connection: GitHubConnection,
  log: Logger = logger,
): Promise<{ projects: number }> {
  requireDemoAdmin(actor, connection);
  const state = await stateCollection().findOne({ _id: STATE_ID });
  const projectIds = (state?.projectIds ?? []).map((id) => new Types.ObjectId(id));
  const demoRepoIds = DEMO_REPOS.map((r) => r.id);

  const Repos = await getRepoModel();
  const repos = await Repos.find(
    { $or: [{ projectId: { $in: projectIds } }, { githubId: { $in: demoRepoIds } }] },
    { _id: 1 },
  ).lean();
  const repoIds = repos.map((r) => r._id);

  await (await getIssueModel()).deleteMany({ repoId: { $in: repoIds } });
  await (await getCommentModel()).deleteMany({ repoId: { $in: repoIds } });
  await (await getSyncEventModel()).deleteMany({ repoId: { $in: [...repoIds, ...repoIds.map(String)] } });
  await Repos.deleteMany({ _id: { $in: repoIds } });
  await (await getWikiPageModel()).deleteMany({ projectId: { $in: projectIds } });
  await (await getWikiPageVersionModel()).deleteMany({ projectId: { $in: projectIds } });
  await (await getDocumentModel()).deleteMany({ projectId: { $in: projectIds } });
  await (await getDocumentVersionModel()).deleteMany({ projectId: { $in: projectIds } });
  const removed = await (await getProjectModel()).deleteMany({ _id: { $in: projectIds } });
  await (await getPersonModel()).deleteMany({ githubId: { $in: DEMO_MEMBERS.map((m) => m.id) } });
  await getDb().collection(DEMO_COLLECTION).deleteMany({});
  await stateCollection().deleteOne({ _id: STATE_ID });

  log.info({ event: "demo_workspace_removed", projects: removed.deletedCount }, "demo workspace removed");
  return { projects: removed.deletedCount };
}
