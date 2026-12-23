import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Avatar, AvatarRow } from "@/components/avatars";
import { MoveSelect } from "@/components/move-select";
import { PageShell } from "@/components/page-shell";
import { GitHubNotConnected, Loading, inputClass } from "@/components/ui";
import { addCommentAction, editIssueAction, setAssigneesAction } from "@/app/projects/issue-actions";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { getIssueDetail } from "@/server/issues/issues.service";
import { COLUMN_TITLES, isStatusLabel } from "@/server/issues/status";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { getProjectBySlug } from "@/server/projects/projects.service";

export default function IssuePage({ params }: PageProps<"/projects/[slug]/issues/[issueId]">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <IssueView params={params} />
      </Suspense>
    </PageShell>
  );
}

async function IssueView({ params }: Pick<PageProps<"/projects/[slug]/issues/[issueId]">, "params">) {
  const actor = await requireUser();
  const { slug, issueId } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const issue = await loadOr404(() => getIssueDetail(actor, project.id, issueId));
  const people = (await listPeopleWithTeams(actor)).filter((p) => p.isActive && p.githubId > 0);
  const connection = getGitHubConnection();
  const assigned = new Set(issue.assignees.map((a) => a.login));
  const labels = issue.labels.filter((l) => !isStatusLabel(l.name));

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Link href={`/projects/${project.slug}/board`} className="text-sm text-zinc-500 hover:text-zinc-900">
          ← {project.name} board
        </Link>
        <h1 className="text-xl font-semibold">
          {issue.title} <span className="font-normal text-zinc-500">#{issue.number}</span>
        </h1>
        <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-600">
          <span>{issue.repoName}</span>
          <span>·</span>
          <span>{COLUMN_TITLES[issue.column]}</span>
          <span>·</span>
          <span>
            opened {formatDateTime(issue.createdAt)}
            {issue.author ? ` by ${issue.author.login}` : ""}
          </span>
          <a href={issue.htmlUrl} target="_blank" rel="noreferrer" className="underline">
            Open on GitHub
          </a>
        </div>
      </div>
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}

      <div className="grid grid-cols-1 gap-8 md:grid-cols-[1fr_16rem]">
        <div className="min-w-0 space-y-8">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Description</h2>
            <ActionForm action={editIssueAction} submitLabel="Save to GitHub" className="space-y-3">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="issueId" value={issue.id} />
              <input name="title" defaultValue={issue.title} required maxLength={256} aria-label="Title" className={inputClass} />
              <textarea name="body" defaultValue={issue.body} rows={10} aria-label="Description" className={`${inputClass} font-mono`} />
            </ActionForm>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Comments ({issue.comments.length})</h2>
            <ul className="space-y-4">
              {issue.comments.map((comment) => (
                <li key={comment.id} className="space-y-1 text-sm">
                  <div className="flex items-center gap-2 text-zinc-600">
                    {comment.author ? <Avatar person={comment.author} /> : null}
                    <span className="font-medium text-zinc-900">{comment.author?.login ?? "unknown"}</span>
                    <a href={comment.htmlUrl} target="_blank" rel="noreferrer" className="hover:underline">
                      {formatDateTime(comment.createdAt)}
                    </a>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-zinc-800">{comment.body}</p>
                </li>
              ))}
            </ul>
            <ActionForm action={addCommentAction} submitLabel="Comment" pendingLabel="Posting…">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="issueId" value={issue.id} />
              <textarea name="body" rows={4} required aria-label="New comment" placeholder="Write a comment…" className={inputClass} />
            </ActionForm>
          </section>
        </div>

        <aside className="space-y-6 text-sm">
          <section className="space-y-2">
            <h2 className="font-semibold">Column</h2>
            <MoveSelect projectId={project.id} issueId={issue.id} column={issue.column} />
          </section>
          <section className="space-y-2">
            <h2 className="font-semibold">Assignees</h2>
            <AvatarRow people={issue.assignees} />
            <ActionForm action={setAssigneesAction} submitLabel="Save assignees" className="space-y-2">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="issueId" value={issue.id} />
              <select
                name="assignees"
                multiple
                defaultValue={[...assigned]}
                aria-label="Assignees"
                className={`${inputClass} h-36`}
              >
                {people.map((p) => (
                  <option key={p.githubId} value={p.login}>
                    {p.name ? `${p.name} (${p.login})` : p.login}
                  </option>
                ))}
              </select>
            </ActionForm>
          </section>
          {labels.length > 0 ? (
            <section className="space-y-2">
              <h2 className="font-semibold">Labels</h2>
              <div className="flex flex-wrap gap-1">
                {labels.map((l) => (
                  <span key={l.name} className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-700">
                    {l.name}
                  </span>
                ))}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
