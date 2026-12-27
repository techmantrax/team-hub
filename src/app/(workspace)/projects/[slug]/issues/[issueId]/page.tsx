import { ExternalLink } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { MoveSelect } from "@/components/move-select";
import { AvatarStack, GitHubNotConnected, Loading, SectionHeader, UserAvatar, inputClass } from "@/components/common";
import { FieldSelect } from "@/components/issues/field-select";
import { IssueLabel } from "@/components/issues/issue-label";
import { IssueStatus } from "@/components/issues/issue-status";
import { CiStatus, PullStateIcon, ReviewStatus } from "@/components/pulls/pull-status";
import { addCommentAction, editIssueAction, setAssigneesAction } from "@/actions/issues";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { getIssueDetail } from "@/server/issues/issues.service";
import { listPullsForIssue } from "@/server/pulls/pulls.service";
import { ISSUE_TYPES, PRIORITIES, PRIORITY_TITLES, TYPE_TITLES, isFieldLabel } from "@/server/issues/fields";
import { isStatusLabel } from "@/server/issues/status";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { cn } from "@/lib/utils";

export default function IssuePage({ params }: PageProps<"/projects/[slug]/issues/[issueId]">) {
  return (
    <>
      <Suspense fallback={<Loading />}>
        <IssueView params={params} />
      </Suspense>
    </>
  );
}

async function IssueView({ params }: Pick<PageProps<"/projects/[slug]/issues/[issueId]">, "params">) {
  const actor = await requireUser();
  const { slug, issueId } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const issue = await loadOr404(() => getIssueDetail(actor, project.id, issueId));
  const pulls = await listPullsForIssue(actor, project.id, issueId);
  const people = (await listPeopleWithTeams(actor)).filter((p) => p.isActive && p.githubId > 0);
  const connection = getGitHubConnection();
  const assigned = new Set(issue.assignees.map((a) => a.login));
  const labels = issue.labels.filter((l) => !isStatusLabel(l.name) && !isFieldLabel(l.name));

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          <span>
            {issue.repoName}#{issue.number}
          </span>
          <a
            href={issue.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-sans hover:text-foreground"
          >
            Open on GitHub
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </div>
        <h2 className="text-2xl font-semibold tracking-tight">{issue.title}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
          <IssueStatus column={issue.column} />
          <span>
            Opened {formatDateTime(issue.createdAt)}
            {issue.author ? (
              <>
                {" "}
                by <span className="text-foreground">{issue.author.login}</span>
              </>
            ) : null}
          </span>
          {issue.closedAt ? <span>Closed {formatDateTime(issue.closedAt)}</span> : null}
        </div>
      </div>
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0 space-y-8">
          <section className="space-y-3">
            <SectionHeader title="Description" description="Saved straight to GitHub. Markdown works." />
            <ActionForm action={editIssueAction} submitLabel="Save to GitHub" className="space-y-3">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="issueId" value={issue.id} />
              <input name="title" defaultValue={issue.title} required maxLength={256} aria-label="Title" className={inputClass} />
              <textarea
                name="body"
                defaultValue={issue.body}
                rows={10}
                aria-label="Description"
                className={cn(inputClass, "font-mono text-[13px] leading-relaxed")}
              />
            </ActionForm>
          </section>

          <section className="space-y-3">
            <SectionHeader title={`Comments (${issue.comments.length})`} />
            {issue.comments.length > 0 ? (
              <ul className="space-y-3">
                {issue.comments.map((comment) => (
                  <li key={comment.id} className="rounded-lg border">
                    <div className="flex items-center gap-2 border-b bg-surface px-3 py-2 text-xs text-muted-foreground">
                      {comment.author ? <UserAvatar person={comment.author} size={18} /> : null}
                      <span className="font-medium text-foreground">{comment.author?.login ?? "unknown"}</span>
                      <a href={comment.htmlUrl} target="_blank" rel="noreferrer" className="hover:underline">
                        {formatDateTime(comment.createdAt)}
                      </a>
                    </div>
                    <p className="px-3 py-2.5 text-sm break-words whitespace-pre-wrap">{comment.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">No comments yet.</p>
            )}
            <ActionForm action={addCommentAction} submitLabel="Comment" pendingLabel="Posting…">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="issueId" value={issue.id} />
              <textarea
                name="body"
                rows={4}
                required
                aria-label="New comment"
                placeholder="Write a comment…"
                className={inputClass}
              />
            </ActionForm>
          </section>
        </div>

        <aside className="space-y-5 lg:border-l lg:pl-6">
          <SidePanel title="Status">
            <MoveSelect projectId={project.id} issueId={issue.id} column={issue.column} />
          </SidePanel>
          <SidePanel title="Priority">
            <FieldSelect
              projectId={project.id}
              issueId={issue.id}
              field="priority"
              value={issue.priority}
              options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_TITLES[p] }))}
              emptyLabel="No priority"
              compact
            />
          </SidePanel>
          <SidePanel title="Type">
            <FieldSelect
              projectId={project.id}
              issueId={issue.id}
              field="type"
              value={issue.type}
              options={ISSUE_TYPES.map((t) => ({ value: t, label: TYPE_TITLES[t] }))}
              emptyLabel="No type"
              compact
            />
          </SidePanel>
          <SidePanel title="Assignees">
            <AvatarStack people={issue.assignees} />
            <ActionForm action={setAssigneesAction} submitLabel="Save assignees" size="sm" className="space-y-2">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="issueId" value={issue.id} />
              <select
                name="assignees"
                multiple
                defaultValue={[...assigned]}
                aria-label="Assignees"
                className={cn(inputClass, "h-32 text-[13px]")}
              >
                {people.map((p) => (
                  <option key={p.githubId} value={p.login}>
                    {p.name ? `${p.name} (${p.login})` : p.login}
                  </option>
                ))}
              </select>
            </ActionForm>
          </SidePanel>
          <SidePanel title="Pull requests">
            {pulls.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                None yet. A PR that says &ldquo;Fixes #{issue.number}&rdquo; shows up here.
              </p>
            ) : (
              <ul className="space-y-2">
                {pulls.map((pull) => (
                  <li key={pull.id} className="space-y-0.5">
                    <a
                      href={pull.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-1.5 text-[13px] hover:underline"
                    >
                      <PullStateIcon state={pull.state} draft={pull.draft} className="mt-0.5" />
                      <span className="min-w-0">
                        <span className="font-mono text-xs text-muted-foreground">#{pull.number}</span> {pull.title}
                      </span>
                    </a>
                    <div className="flex items-center gap-2 pl-5">
                      {pull.state === "open" ? <CiStatus ci={pull.ci} withLabel /> : null}
                      <ReviewStatus decision={pull.reviewDecision} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SidePanel>
          <SidePanel title="Labels">
            {labels.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {labels.map((l) => (
                  <IssueLabel key={l.name} name={l.name} color={l.color} />
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-muted-foreground">None</p>
            )}
          </SidePanel>
          <SidePanel title="Repository">
            <span className="font-mono text-[13px]">{issue.repoName}</span>
          </SidePanel>
        </aside>
      </div>
    </div>
  );
}

function SidePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}
