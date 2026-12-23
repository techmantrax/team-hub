import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { GitHubNotConnected, Loading, inputClass } from "@/components/ui";
import { createIssueAction } from "@/app/projects/issue-actions";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { COLUMNS, COLUMN_TITLES } from "@/server/issues/status";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";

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
    <section className="max-w-2xl space-y-6">
      <Link href={`/projects/${project.slug}/board`} className="text-sm text-zinc-500 hover:text-zinc-900">
        ← {project.name} board
      </Link>
      <h1 className="text-xl font-semibold">New issue</h1>
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      <ActionForm action={createIssueAction} submitLabel="Create on GitHub" pendingLabel="Creating…" primary className="space-y-4">
        <input type="hidden" name="projectId" value={project.id} />
        <input type="hidden" name="slug" value={project.slug} />
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Repo</span>
            <select name="repoId" required className={inputClass} defaultValue={repos[0]?.id}>
              {repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Column</span>
            <select name="column" className={inputClass} defaultValue="todo">
              {COLUMNS.map((c) => (
                <option key={c} value={c}>
                  {COLUMN_TITLES[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Title</span>
          <input name="title" required maxLength={256} className={inputClass} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Description</span>
          <textarea name="body" rows={8} className={`${inputClass} font-mono`} placeholder="Markdown works, as on GitHub." />
        </label>
      </ActionForm>
    </section>
  );
}
