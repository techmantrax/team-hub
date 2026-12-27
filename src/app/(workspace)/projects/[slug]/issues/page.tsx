import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GitHubNotConnected, LoadingState, primaryButtonClass } from "@/components/common";
import { IssueFilterBar, IssueTable } from "@/components/issues/issue-list";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { listIssues } from "@/server/issues/issues.service";
import { parseIssueListParams, toListFilters } from "@/server/issues/list-params";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";

export const metadata: Metadata = { title: "Issues" };

export default function ProjectIssuesPage({ params, searchParams }: PageProps<"/projects/[slug]/issues">) {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <ProjectIssues params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ProjectIssues({ params, searchParams }: Pick<PageProps<"/projects/[slug]/issues">, "params" | "searchParams">) {
  const actor = await requireUser();
  const { slug } = await params;
  const query = parseIssueListParams(await searchParams);
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [list, repos, people] = await Promise.all([
    listIssues(actor, { ...toListFilters(query, actor.githubId), projectId: project.id }),
    listProjectRepos(actor, project.id),
    listPeopleWithTeams(actor),
  ]);
  const connection = getGitHubConnection();
  const base = `/projects/${project.slug}/issues`;

  return (
    <div className="space-y-4">
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      <IssueFilterBar
        base={base}
        params={query}
        people={people
          .filter((p) => p.isActive && p.githubId > 0)
          .map((p) => ({ value: String(p.githubId), label: p.name ?? p.login }))}
        repos={repos.map((r) => ({ value: r.id, label: r.name }))}
        actions={
          repos.length > 0 ? (
            <Link href={`/projects/${project.slug}/issues/new`} className={primaryButtonClass}>
              <Plus />
              New issue
            </Link>
          ) : null
        }
      />
      <IssueTable
        list={list}
        emptyText={
          repos.length === 0
            ? "Link a GitHub repo on the Overview tab. Its issues show up here."
            : "Try other filters, or create an issue."
        }
      />
    </div>
  );
}
