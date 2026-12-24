import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { GitHubNotConnected, Loading, PageHeader, inputClass, labelClass, selectClass } from "@/components/common";
import { createIssueAction } from "@/actions/issues";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { COLUMNS, COLUMN_TITLES } from "@/server/issues/status";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";
import { cn } from "@/lib/utils";

export default function NewIssuePage({ params }: PageProps<"/projects/[slug]/issues/new">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <NewIssueForm params={params} />
      </Suspense>
    </PageShell>
  );
}

async function NewIssueForm({ params }: Pick<PageProps<"/projects/[slug]/issues/new">, "params">) {
  const actor = await requireUser();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const repos = await listProjectRepos(actor, project.id);
  const connection = getGitHubConnection();

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="New issue" description={`Created on GitHub in one of ${project.name}'s repos.`} />
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      <ActionForm
        action={createIssueAction}
        submitLabel="Create on GitHub"
        pendingLabel="Creating…"
        primary
        className="space-y-5"
      >
        <input type="hidden" name="projectId" value={project.id} />
        <input type="hidden" name="slug" value={project.slug} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className={labelClass}>Repo</span>
            <select name="repoId" required className={selectClass} defaultValue={repos[0]?.id}>
              {repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className={labelClass}>Status</span>
            <select name="column" className={selectClass} defaultValue="todo">
              {COLUMNS.map((c) => (
                <option key={c} value={c}>
                  {COLUMN_TITLES[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1.5">
          <span className={labelClass}>Title</span>
          <input name="title" required maxLength={256} autoFocus className={inputClass} />
        </label>
        <label className="block space-y-1.5">
          <span className={labelClass}>Description</span>
          <textarea
            name="body"
            rows={8}
            className={cn(inputClass, "font-mono text-[13px]")}
            placeholder="Markdown works, as on GitHub."
          />
        </label>
      </ActionForm>
    </div>
  );
}
