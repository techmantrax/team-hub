import { Inbox, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AvatarStack, EmptyState, GitHubNotConnected, LoadingState, primaryButtonClass } from "@/components/common";
import { FieldSelect } from "@/components/issues/field-select";
import { PriorityIcon, TypeIcon } from "@/components/issues/issue-fields";
import { formatDate } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { PRIORITIES, PRIORITY_TITLES } from "@/server/issues/fields";
import { getBacklog } from "@/server/issues/issues.service";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";

export const metadata: Metadata = { title: "Backlog" };

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_TITLES[p] }));

export default function BacklogPage({ params }: PageProps<"/projects/[slug]/backlog">) {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <Backlog params={params} />
    </Suspense>
  );
}

async function Backlog({ params }: Pick<PageProps<"/projects/[slug]/backlog">, "params">) {
  const actor = await requireUser();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [groups, repos] = await Promise.all([getBacklog(actor, project.id), listProjectRepos(actor, project.id)]);
  const connection = getGitHubConnection();
  const total = groups.reduce((n, g) => n + g.issues.length, 0);

  return (
    <div className="space-y-5">
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          Open issues not started yet, most urgent first. Set a priority here; it is saved on GitHub as a label.
        </p>
        {repos.length > 0 ? (
          <Link href={`/projects/${project.slug}/issues/new`} className={primaryButtonClass}>
            <Plus />
            New issue
          </Link>
        ) : null}
      </div>

      {total === 0 ? (
        <EmptyState icon={Inbox} title="Backlog is empty">
          {repos.length === 0 ? "Link a GitHub repo on the Overview tab." : "Issues in To do show up here."}
        </EmptyState>
      ) : (
        groups
          .filter((g) => g.issues.length > 0)
          .map((group) => (
            <section
              key={group.priority ?? "none"}
              className="space-y-2"
              aria-label={group.priority ? PRIORITY_TITLES[group.priority] : "No priority"}
            >
              <h2 className="flex items-center gap-2 text-[13px] font-medium">
                <PriorityIcon priority={group.priority} />
                {group.priority ? PRIORITY_TITLES[group.priority] : "No priority"}
                <span className="font-normal text-muted-foreground tabular-nums">{group.issues.length}</span>
              </h2>
              <ul className="divide-y rounded-lg border">
                {group.issues.map((issue) => (
                  <li key={issue.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <span className="w-24 shrink-0 truncate font-mono text-xs text-muted-foreground">
                      {issue.repoName}#{issue.number}
                    </span>
                    {issue.type ? <TypeIcon type={issue.type} /> : null}
                    <Link
                      href={`/projects/${project.slug}/issues/${issue.id}`}
                      className="min-w-0 flex-1 truncate text-sm hover:underline"
                    >
                      {issue.title}
                    </Link>
                    <AvatarStack people={issue.assignees} size={20} />
                    <span className="hidden w-20 text-right text-xs text-muted-foreground tabular-nums md:inline">
                      {formatDate(issue.updatedAt)}
                    </span>
                    <FieldSelect
                      projectId={project.id}
                      issueId={issue.id}
                      field="priority"
                      value={issue.priority}
                      options={PRIORITY_OPTIONS}
                      emptyLabel="No priority"
                      compact
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
