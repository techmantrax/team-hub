import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { EmptyState, GitHubNotConnected, Loading, inputClass } from "@/components/ui";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import {
  archiveProjectAction,
  linkRepoAction,
  resyncRepoAction,
  unlinkRepoAction,
  updateProjectAction,
} from "@/app/projects/actions";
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
} from "@/server/projects/projects.service";
import { loadOr404 } from "@/server/http/not-found";
import { formatDateTime } from "@/lib/format";

const SYNC_STATE = {
  not_started: "not imported yet",
  importing: "importing…",
  ok: "in sync",
  failed: "last import failed (see Sync)",
} as const;

export default function ProjectPage({ params }: PageProps<"/projects/[slug]">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <ProjectOverview params={params} />
      </Suspense>
    </PageShell>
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
      <ProjectNav project={project} active="overview" />

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Repositories</h2>
        {repos.length === 0 ? (
          <EmptyState>No repos linked yet.{isAdmin ? " Link one below to bring in its issues." : ""}</EmptyState>
        ) : (
          <ul className="divide-y divide-zinc-200 border-y border-zinc-200 text-sm">
            {repos.map((repo) => (
              <li key={repo.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {repo.fullName}
                  </a>
                  <div className="text-zinc-500">
                    {repo.isPrivate ? "Private" : "Public"} · labels {repo.labelsReady ? "ready" : "not set up"} ·{" "}
                    {SYNC_STATE[repo.syncState]}
                    {repo.lastSyncedAt ? `, last synced ${formatDateTime(repo.lastSyncedAt)}` : ""}
                  </div>
                </div>
                {isAdmin ? (
                  <div className="flex items-center gap-2">
                    <ActionForm
                      action={resyncRepoAction}
                      submitLabel="Sync"
                      pendingLabel="Starting…"
                      className="flex items-center gap-2"
                    >
                      <input type="hidden" name="repoId" value={repo.id} />
                      <input type="hidden" name="since" value={repo.lastSyncedAt?.toISOString() ?? ""} />
                    </ActionForm>
                    <ActionForm
                      action={resyncRepoAction}
                      submitLabel="Full re-import"
                      pendingLabel="Starting…"
                      className="flex items-center gap-2"
                    >
                      <input type="hidden" name="repoId" value={repo.id} />
                      <input type="hidden" name="full" value="true" />
                    </ActionForm>
                    <ActionForm
                      action={unlinkRepoAction}
                      submitLabel="Unlink"
                      pendingLabel="Unlinking…"
                      className="flex items-center gap-2"
                      confirm={`Unlink ${repo.fullName} from ${project.name}? Its issues stay on GitHub.`}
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

      {isAdmin ? (
        <section className="max-w-lg space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Details</h2>
          <ActionForm action={updateProjectAction} submitLabel="Save">
            <input type="hidden" name="projectId" value={project.id} />
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Name</span>
              <input name="name" defaultValue={project.name} required minLength={2} maxLength={80} className={inputClass} />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Description</span>
              <textarea name="description" defaultValue={project.description} maxLength={500} rows={3} className={inputClass} />
            </label>
          </ActionForm>
          <ActionForm
            action={archiveProjectAction}
            submitLabel={project.archived ? "Restore project" : "Archive project"}
            pendingLabel="…"
            confirm={project.archived ? undefined : `Archive ${project.name}? It will be hidden from the project list.`}
          >
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="archived" value={project.archived ? "false" : "true"} />
          </ActionForm>
        </section>
      ) : null}
    </div>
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
    return <p className="text-sm text-zinc-700">Could not load repos from GitHub. Try again in a minute.</p>;
  }
  const free = available.filter((repo) => repo.linkedProjectId === null);
  if (free.length === 0) {
    return <p className="text-sm text-zinc-500">Every repo the GitHub App can see is already linked to a project.</p>;
  }

  return (
    <ActionForm
      action={linkRepoAction}
      submitLabel="Link repo"
      pendingLabel="Linking…"
      className="flex flex-wrap items-center gap-3"
    >
      <input type="hidden" name="projectId" value={project.id} />
      <select name="repoGithubId" aria-label="Repository" className={`${inputClass} max-w-sm`} required defaultValue="">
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
