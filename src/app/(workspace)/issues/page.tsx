import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState, PageHeader } from "@/components/common";
import { IssueFilterBar, IssueTable } from "@/components/issues/issue-list";
import { PageShell } from "@/components/page-shell";
import { requireUser } from "@/server/auth/current-user";
import { listIssues } from "@/server/issues/issues.service";
import { parseIssueListParams, toListFilters } from "@/server/issues/list-params";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { listProjects } from "@/server/projects/projects.service";

export const metadata: Metadata = { title: "Issues" };

export default function IssuesPage({ searchParams }: PageProps<"/issues">) {
  return (
    <PageShell>
      <PageHeader
        title="Issues"
        description="Issues from every active project. Filters are in the URL, so you can share a view."
      />
      <Suspense fallback={<LoadingState rows={6} />}>
        <AllIssues searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function AllIssues({ searchParams }: Pick<PageProps<"/issues">, "searchParams">) {
  const actor = await requireUser();
  const query = parseIssueListParams(await searchParams);
  const [projects, people] = await Promise.all([listProjects(actor), listPeopleWithTeams(actor)]);
  const project = query.project ? projects.find((p) => p.slug === query.project) : undefined;
  const list = await listIssues(actor, {
    ...toListFilters({ ...query, repo: "" }, actor.githubId),
    // An unknown project slug shows nothing rather than everything.
    projectId: query.project ? (project?.id ?? "none") : undefined,
  });

  return (
    <div className="space-y-4">
      <IssueFilterBar
        base="/issues"
        params={query}
        people={people
          .filter((p) => p.isActive && p.githubId > 0)
          .map((p) => ({ value: String(p.githubId), label: p.name ?? p.login }))}
        projects={projects.map((p) => ({ value: p.slug, label: p.name }))}
      />
      <IssueTable list={list} showProject emptyText="Try other filters. Issues come from the GitHub repos linked to projects." />
    </div>
  );
}
