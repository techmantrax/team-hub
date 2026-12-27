import { ExternalLink, FolderGit2 } from "lucide-react";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { ActivityFeed } from "@/components/activity/activity-feed";
import {
  EmptyState,
  GitHubNotConnected,
  Loading,
  LoadingState,
  SectionHeader,
  ErrorState,
  inputClass,
  labelClass,
  selectClass,
} from "@/components/common";
import {
  archiveProjectAction,
  linkRepoAction,
  resyncRepoAction,
  unlinkRepoAction,
  updateProjectAction,
} from "@/actions/projects";
import { listProjectActivity } from "@/server/activity/activity.service";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";
import {
  getProjectBySlug,
  listAvailableRepos,
  listProjectRepos,
  type AvailableRepo,
  type Project,
  type Repo,
} from "@/server/projects/projects.service";
import { loadOr404 } from "@/server/http/not-found";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const SYNC_STATE = {
  not_started: "Not imported yet",
  importing: "Importing…",
  ok: "In sync",
  failed: "Last import failed (see Settings → Synchronization)",
} as const;

export default function ProjectPage({ params }: PageProps<"/projects/[slug]">) {
  return (
    <>
      <Suspense fallback={<Loading />}>
        <ProjectOverview params={params} />
      </Suspense>
    </>
  );
}

async function ProjectOverview({ params }: Pick<PageProps<"/projects/[slug]">, "params">) {
  const actor = await requireUser();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const repos = await listProjectRepos(actor, project.id);
  const isAdmin = actor.role === "admin";

  return (
    <div className="space-y-8">

      <section className="space-y-3">
        <SectionHeader
          title="Repositories"
          description="Issues in these repos show on the board. A repo belongs to one project."
        />
        {repos.length === 0 ? (
          <EmptyState icon={FolderGit2} title="No repos linked yet">
            {isAdmin ? "Link one below to bring in its issues." : "An admin links repos to projects."}
          </EmptyState>
        ) : (
          <ul className="divide-y rounded-lg border">
            {repos.map((repo) => (
              <li key={repo.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 space-y-0.5">
                  <a
                    href={repo.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-[13px] font-medium hover:underline"
                  >
                    {repo.fullName}
                    <ExternalLink className="size-3 text-muted-foreground" aria-hidden />
                  </a>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <SyncState state={repo.syncState} />
                    <span>{repo.isPrivate ? "Private" : "Public"}</span>
                    <span>Labels {repo.labelsReady ? "ready" : "not set up"}</span>
                    {repo.lastSyncedAt ? <span>Last synced {formatDateTime(repo.lastSyncedAt)}</span> : null}
                  </div>
                </div>
                {isAdmin ? (
                  <div className="flex items-center gap-1.5">
                    <ActionForm
                      action={resyncRepoAction}
                      submitLabel="Sync"
                      pendingLabel="Starting…"
                      size="sm"
                      className="flex items-center gap-2"
                    >
                      <input type="hidden" name="repoId" value={repo.id} />
                      <input type="hidden" name="since" value={repo.lastSyncedAt?.toISOString() ?? ""} />
                    </ActionForm>
                    <ActionForm
                      action={resyncRepoAction}
                      submitLabel="Full re-import"
                      pendingLabel="Starting…"
                      size="sm"
                      className="flex items-center gap-2"
                    >
                      <input type="hidden" name="repoId" value={repo.id} />
                      <input type="hidden" name="full" value="true" />
                    </ActionForm>
                    <ActionForm
                      action={unlinkRepoAction}
                      submitLabel="Unlink"
                      pendingLabel="Unlinking…"
                      size="sm"
                      destructive
                      className="flex items-center gap-2"
                      confirmTitle={`Unlink ${repo.fullName}?`}
                      confirm={`Its issues leave ${project.name}'s board. Nothing changes on GitHub.`}
                    >
                      <input type="hidden" name="projectId" value={project.id} />
                      <input type="hidden" name="repoId" value={repo.id} />
                    </ActionForm>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {isAdmin ? <LinkRepo actor={actor} project={project} /> : null}
      </section>

      <section className="space-y-3">
        <SectionHeader title="Recent activity" description="Changes made here and on GitHub: issues, pull requests, wiki pages and documents." />
        <Suspense fallback={<LoadingState rows={4} />}>
          <ProjectActivity actor={actor} projectId={project.id} />
        </Suspense>
      </section>

      {isAdmin ? (
        <section className="max-w-xl space-y-3">
          <SectionHeader title="Details" />
          <ActionForm action={updateProjectAction} submitLabel="Save" className="space-y-4">
            <input type="hidden" name="projectId" value={project.id} />
            <label className="block space-y-1.5">
              <span className={labelClass}>Name</span>
              <input name="name" defaultValue={project.name} required minLength={2} maxLength={80} className={inputClass} />
            </label>
            <label className="block space-y-1.5">
              <span className={labelClass}>Description</span>
              <textarea name="description" defaultValue={project.description} maxLength={500} rows={3} className={inputClass} />
            </label>
          </ActionForm>
        </section>
      ) : null}

      {isAdmin ? (
        <section className="max-w-xl space-y-3">
          <SectionHeader
            title={project.archived ? "Restore project" : "Archive project"}
            description={
              project.archived
                ? "Brings the project back to the sidebar and project list."
                : "Hides the project from the sidebar and project list. Nothing is deleted, and you can restore it."
            }
          />
          <ActionForm
            action={archiveProjectAction}
            submitLabel={project.archived ? "Restore project" : "Archive project"}
            pendingLabel="Saving…"
            destructive={!project.archived}
            confirmTitle={`Archive ${project.name}?`}
            confirm={
              project.archived ? undefined : "It will be hidden from the sidebar and project list. You can restore it later."
            }
          >
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="archived" value={project.archived ? "false" : "true"} />
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}

const STATE_DOT = {
  not_started: "bg-muted-foreground/50",
  importing: "bg-warning",
  ok: "bg-success",
  failed: "bg-destructive",
} as const;

function SyncState({ state }: { state: Repo["syncState"] }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-foreground">
      <span aria-hidden className={cn("size-1.5 rounded-full", STATE_DOT[state])} />
      {SYNC_STATE[state]}
    </span>
  );
}

async function LinkRepo({ actor, project }: { actor: Person; project: Project }) {
  const connection = getGitHubConnection();
  if (!connection.connected) return <GitHubNotConnected missing={connection.missing} />;

  let available: AvailableRepo[];
  try {
    available = await listAvailableRepos(actor, connection.gateway);
  } catch (error) {
    logger.error({ event: "list_repos_failed", err: error }, "could not list installation repos");
    return <ErrorState title="Could not load repos from GitHub">Try again in a minute.</ErrorState>;
  }
  const free = available.filter((repo) => repo.linkedProjectId === null);
  if (free.length === 0) {
    return <p className="text-sm text-muted-foreground">Every repo the GitHub App can see is already linked to a project.</p>;
  }

  return (
    <ActionForm
      action={linkRepoAction}
      submitLabel="Link repo"
      pendingLabel="Linking…"
      className="flex flex-wrap items-center gap-3"
    >
      <input type="hidden" name="projectId" value={project.id} />
      <select name="repoGithubId" aria-label="Repository" className={cn(selectClass, "max-w-sm")} required defaultValue="">
        <option value="" disabled>
          Choose a repo…
        </option>
        {free.map((repo) => (
          <option key={repo.id} value={repo.id}>
            {repo.fullName}
          </option>
        ))}
      </select>
    </ActionForm>
  );
}

async function ProjectActivity({ actor, projectId }: { actor: Person; projectId: string }) {
  const items = await listProjectActivity(actor, projectId, 20);
  return <ActivityFeed items={items} emptyText="Opening, moving and commenting on issues, merging pull requests and editing pages show up here." />;
}
