import { FolderGit2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { createProjectAction } from "@/actions/projects";
import { ActionForm } from "@/components/action-form";
import { ErrorState, LoadingState, Notice, PageHeader, inputClass, labelClass } from "@/components/common";
import { PageShell } from "@/components/page-shell";
import { requireAdminPage } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";
import { listAvailableRepos, type AvailableRepo } from "@/server/projects/projects.service";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <PageShell className="max-w-xl">
      <Suspense fallback={<LoadingState rows={4} />}>
        <NewProjectForm />
      </Suspense>
    </PageShell>
  );
}

async function NewProjectForm() {
  const admin = await requireAdminPage();
  return (
    <>
      <PageHeader title="New project" description="A project groups GitHub repos with their board, documents and wiki." />
      <ActionForm
        action={createProjectAction}
        submitLabel="Create project"
        pendingLabel="Creating…"
        primary
        className="space-y-6"
      >
        <label className="block space-y-1.5">
          <span className={labelClass}>Name</span>
          <input name="name" required minLength={2} maxLength={80} autoFocus className={inputClass} placeholder="e.g. Website" />
        </label>
        <label className="block space-y-1.5">
          <span className={labelClass}>Description</span>
          <textarea
            name="description"
            maxLength={500}
            rows={3}
            className={inputClass}
            placeholder="One line on what this project is for"
          />
        </label>
        <RepoPicker admin={admin} />
      </ActionForm>
    </>
  );
}

/** Repos the GitHub App can see that no project has yet. Ticked ones are linked and imported on create. */
async function RepoPicker({ admin }: { admin: Person }) {
  const connection = getGitHubConnection();
  if (!connection.connected) {
    return <Notice>Repos can be linked once GitHub is connected. You can create the project now and link them later.</Notice>;
  }
  let repos: AvailableRepo[];
  try {
    repos = await listAvailableRepos(admin, connection.gateway);
  } catch (error) {
    logger.error(
      { event: "list_repos_failed", reason: error instanceof Error ? error.message : String(error) },
      "could not list repos",
    );
    return (
      <ErrorState title="Could not load repos from GitHub">
        Create the project now and link repos from its Overview later.
      </ErrorState>
    );
  }
  const free = repos.filter((r) => r.linkedProjectId === null);
  return (
    <fieldset className="space-y-2">
      <legend className={labelClass}>GitHub repos</legend>
      <p className="text-[13px] text-muted-foreground">
        Their issues fill the board. A repo belongs to one project. {connection.demo ? "These are demo repos." : null}
      </p>
      {free.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-3 text-[13px] text-muted-foreground">
          Every repo the GitHub App can see is already in a project.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {free.map((repo) => (
            <li key={repo.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-accent/50">
                <input type="checkbox" name="repoGithubId" value={repo.id} className="size-4 accent-primary" />
                <FolderGit2 className="size-4 text-muted-foreground" aria-hidden />
                <span className="font-mono text-[13px]">{repo.fullName}</span>
                <span className="ml-auto text-xs text-muted-foreground">{repo.isPrivate ? "Private" : "Public"}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
