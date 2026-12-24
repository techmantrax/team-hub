import { isValidObjectId } from "mongoose";
import { z } from "zod";
import type { GitHubGateway, GhRepo } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { getIssueModel } from "@/server/issues/issue.model";
import { getPullModel } from "@/server/pulls/pull.model";
import { STATUS_LABELS } from "@/server/issues/status";
import { logger, type Logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel, type ProjectDoc, type RepoDoc } from "@/server/projects/project.model";
import { recordSyncEvent } from "@/server/sync/sync-log";

export type Project = {
  id: string;
  name: string;
  slug: string;
  description: string;
  archived: boolean;
  createdAt: Date;
};

export type Repo = {
  id: string;
  githubId: number;
  fullName: string;
  owner: string;
  name: string;
  htmlUrl: string;
  isPrivate: boolean;
  projectId: string | null;
  labelsReady: boolean;
  syncState: "not_started" | "importing" | "ok" | "failed";
  lastSyncedAt: Date | null;
};

type WithId<T> = T & { _id: { toString(): string } };

function toProject(doc: WithId<ProjectDoc>): Project {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? "",
    archived: Boolean(doc.archivedAt),
    createdAt: (doc as unknown as { createdAt: Date }).createdAt,
  };
}

export function toRepo(doc: WithId<RepoDoc>): Repo {
  return {
    id: doc._id.toString(),
    githubId: doc.githubId,
    fullName: doc.fullName,
    owner: doc.owner,
    name: doc.name,
    htmlUrl: doc.htmlUrl,
    isPrivate: doc.isPrivate ?? true,
    projectId: doc.projectId ? doc.projectId.toString() : null,
    labelsReady: Boolean(doc.labelsReadyAt),
    syncState: (doc.syncState ?? "not_started") as Repo["syncState"],
    lastSyncedAt: doc.lastSyncedAt ?? null,
  };
}

function requireAdmin(actor: Person): void {
  if (!actor.isActive || actor.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Only admins can do this.");
  }
}

function requireActive(actor: Person): void {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
}

const projectInput = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80, "Name must be 80 characters or fewer."),
  description: z.string().trim().max(500, "Description must be 500 characters or fewer.").default(""),
});

function parseProjectInput(raw: unknown) {
  const parsed = projectInput.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(400, "INVALID_INPUT", issue.message, String(issue.path[0] ?? ""));
  }
  return parsed.data;
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "project";
}

// ---------- projects ----------

export async function listProjects(actor: Person, options: { includeArchived?: boolean } = {}): Promise<Project[]> {
  requireActive(actor);
  const Projects = await getProjectModel();
  const filter = options.includeArchived ? {} : { archivedAt: null };
  const docs = await Projects.find(filter).sort({ name: 1 }).lean();
  return docs.map((d) => toProject(d as WithId<ProjectDoc>));
}

export async function getProjectBySlug(actor: Person, slug: string): Promise<Project> {
  requireActive(actor);
  const Projects = await getProjectModel();
  const doc = await Projects.findOne({ slug }).lean();
  if (!doc) throw new AppError(404, "NOT_FOUND", "Project not found.");
  return toProject(doc as WithId<ProjectDoc>);
}

export async function createProject(actor: Person, raw: unknown, log: Logger = logger): Promise<Project> {
  requireAdmin(actor);
  const input = parseProjectInput(raw);
  const Projects = await getProjectModel();

  const base = slugify(input.name);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    try {
      const doc = await Projects.create({ ...input, slug, createdBy: actor.id, updatedBy: actor.id });
      log.info({ event: "project_created", actor_id: actor.id, project_id: doc._id.toString(), slug }, "project created");
      return toProject(doc.toObject() as WithId<ProjectDoc>);
    } catch (error) {
      if (isDuplicateKey(error)) continue;
      throw error;
    }
  }
  throw new AppError(409, "SLUG_TAKEN", "Too many projects with this name. Choose another name.", "name");
}

export async function updateProject(actor: Person, projectId: string, raw: unknown): Promise<Project> {
  requireAdmin(actor);
  const input = parseProjectInput(raw);
  const Projects = await getProjectModel();
  const doc = isValidObjectId(projectId)
    ? await Projects.findByIdAndUpdate(projectId, { $set: { ...input, updatedBy: actor.id } }, { returnDocument: "after", lean: true })
    : null;
  if (!doc) throw new AppError(404, "NOT_FOUND", "Project not found.");
  return toProject(doc as WithId<ProjectDoc>);
}

export async function setProjectArchived(actor: Person, projectId: string, archived: boolean): Promise<Project> {
  requireAdmin(actor);
  const Projects = await getProjectModel();
  const doc = isValidObjectId(projectId)
    ? await Projects.findByIdAndUpdate(
        projectId,
        { $set: { archivedAt: archived ? new Date() : null, updatedBy: actor.id } },
        { returnDocument: "after", lean: true },
      )
    : null;
  if (!doc) throw new AppError(404, "NOT_FOUND", "Project not found.");
  return toProject(doc as WithId<ProjectDoc>);
}

// ---------- repos ----------

export async function listProjectRepos(actor: Person, projectId: string): Promise<Repo[]> {
  requireActive(actor);
  const Repos = await getRepoModel();
  const docs = await Repos.find({ projectId }).sort({ fullName: 1 }).lean();
  return docs.map((d) => toRepo(d as WithId<RepoDoc>));
}

export type AvailableRepo = GhRepo & { linkedProjectId: string | null };

/** Repos the GitHub App can see, with the project each is already linked to (if any). */
export async function listAvailableRepos(actor: Person, gh: GitHubGateway): Promise<AvailableRepo[]> {
  requireAdmin(actor);
  const repos = await gh.listInstallationRepos();
  const Repos = await getRepoModel();
  const stored = await Repos.find({ githubId: { $in: repos.map((r) => r.id) } }, { githubId: 1, projectId: 1 }).lean();
  const links = new Map(stored.map((r) => [r.githubId, r.projectId ? r.projectId.toString() : null]));
  return repos
    .map((r) => ({ ...r, linkedProjectId: links.get(r.id) ?? null }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/**
 * Links a repo to a project and creates the board's status labels in it.
 * If label setup fails the repo stays linked; the failure is in the sync log and can be retried.
 */
export async function linkRepo(
  actor: Person,
  projectId: string,
  repoGithubId: number,
  gh: GitHubGateway,
  log: Logger = logger,
): Promise<Repo> {
  requireAdmin(actor);
  const Projects = await getProjectModel();
  const project = isValidObjectId(projectId) ? await Projects.findById(projectId).lean() : null;
  if (!project) throw new AppError(404, "NOT_FOUND", "Project not found.");

  const visible = (await gh.listInstallationRepos()).find((r) => r.id === repoGithubId);
  if (!visible) {
    throw new AppError(404, "REPO_NOT_VISIBLE", "The GitHub App cannot see this repo. Install the app on it first.", "repo");
  }

  const Repos = await getRepoModel();
  const existing = await Repos.findOne({ githubId: repoGithubId }).lean();
  if (existing?.projectId && existing.projectId.toString() !== projectId) {
    throw new AppError(409, "REPO_ALREADY_LINKED", "This repo is already linked to another project.", "repo");
  }

  const doc = await Repos.findOneAndUpdate(
    { githubId: repoGithubId },
    {
      $set: {
        owner: visible.owner,
        name: visible.name,
        fullName: visible.fullName,
        isPrivate: visible.isPrivate,
        htmlUrl: visible.htmlUrl,
        defaultBranch: visible.defaultBranch,
        projectId: project._id,
        updatedBy: actor.id,
      },
      $setOnInsert: { githubId: repoGithubId, createdBy: actor.id },
    },
    { upsert: true, returnDocument: "after", lean: true },
  );
  if (!doc) throw new Error("Repo upsert returned nothing");
  // Issues already imported for this repo (e.g. it was linked before) move with it.
  await (await getIssueModel()).updateMany({ repoId: doc._id }, { $set: { projectId: project._id } });
  await (await getPullModel()).updateMany({ repoId: doc._id }, { $set: { projectId: project._id } });
  log.info({ event: "repo_linked", actor_id: actor.id, project_id: projectId, repo: visible.fullName }, "repo linked");

  await ensureStatusLabels(toRepo(doc as WithId<RepoDoc>), gh, actor.id, log);
  const fresh = await Repos.findById(doc._id).lean();
  return toRepo(fresh as WithId<RepoDoc>);
}

export async function ensureStatusLabels(repo: Repo, gh: GitHubGateway, actor = "system", log: Logger = logger): Promise<boolean> {
  const Repos = await getRepoModel();
  try {
    const results = [];
    for (const label of STATUS_LABELS) {
      results.push(await gh.ensureLabel(repo.owner, repo.name, { name: label.name, color: label.color, description: label.description }));
    }
    await Repos.updateOne({ _id: repo.id }, { $set: { labelsReadyAt: new Date(), updatedBy: actor } });
    const created = results.filter((r) => r === "created").length;
    await recordSyncEvent({
      kind: "labels",
      direction: "out",
      status: "ok",
      repoId: repo.id,
      subject: repo.fullName,
      actor,
      message: `Status labels ready (${created} created, ${results.length - created} already there)`,
    });
    return true;
  } catch (error) {
    await recordSyncEvent({
      kind: "labels",
      direction: "out",
      status: "failed",
      repoId: repo.id,
      subject: repo.fullName,
      actor,
      message: "Could not create status labels",
      error,
    });
    log.error({ event: "labels_failed", repo: repo.fullName, err: error }, "status labels failed");
    return false;
  }
}

export async function unlinkRepo(actor: Person, projectId: string, repoId: string, log: Logger = logger): Promise<void> {
  requireAdmin(actor);
  const Repos = await getRepoModel();
  const result = isValidObjectId(repoId) && isValidObjectId(projectId)
    ? await Repos.updateOne({ _id: repoId, projectId }, { $set: { projectId: null, updatedBy: actor.id } })
    : { matchedCount: 0 };
  if (result.matchedCount === 0) throw new AppError(404, "NOT_FOUND", "Repo is not linked to this project.");
  await (await getIssueModel()).updateMany({ repoId }, { $set: { projectId: null } });
  await (await getPullModel()).updateMany({ repoId }, { $set: { projectId: null } });
  log.info({ event: "repo_unlinked", actor_id: actor.id, project_id: projectId, repo_id: repoId }, "repo unlinked");
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === 11000;
}
