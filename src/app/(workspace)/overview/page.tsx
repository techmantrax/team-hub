import { CircleDot, FolderPlus, LayoutList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActivityFeed } from "@/components/activity/activity-feed";
import { EmptyState, LoadingState, PageHeader, SectionHeader, primaryButtonClass } from "@/components/common";
import { IssueStatusIcon } from "@/components/issues/issue-status";
import { ProjectMark } from "@/components/layout/project-mark";
import { PageShell } from "@/components/page-shell";
import { formatDate } from "@/lib/format";
import { listRecentActivity } from "@/server/activity/activity.service";
import { requireUser } from "@/server/auth/current-user";
import { listMyOpenIssues } from "@/server/issues/issues.service";
import { listProjects } from "@/server/projects/projects.service";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <PageShell>
      <PageHeader title="Overview" description="Open issues assigned to you, recent activity, and every active project." />
      <section className="space-y-3">
        <SectionHeader title="Assigned to you" description="Open issues across all projects, latest change first." />
        <Suspense fallback={<LoadingState rows={4} />}>
          <AssignedToMe />
        </Suspense>
      </section>
      <section className="space-y-3">
        <SectionHeader title="Recent activity" description="The latest changes across active projects." />
        <Suspense fallback={<LoadingState rows={4} />}>
          <RecentActivity />
        </Suspense>
      </section>
      <section className="space-y-3">
        <SectionHeader title="Projects" />
        <Suspense fallback={<LoadingState rows={3} />}>
          <ProjectList />
        </Suspense>
      </section>
    </PageShell>
  );
}

async function AssignedToMe() {
  const actor = await requireUser();
  const issues = await listMyOpenIssues(actor, 50);
  if (issues.length === 0) {
    return (
      <EmptyState icon={CircleDot} title="Nothing assigned to you">
        Issues assigned to @{actor.login} on GitHub show up here once their repo is linked to a project.
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y rounded-lg border">
      {issues.map((issue) => (
        <li key={issue.id}>
          <Link
            href={`/projects/${issue.projectSlug}/issues/${issue.id}`}
            className="flex items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-accent/50"
          >
            <IssueStatusIcon column={issue.column} />
            <span className="w-20 shrink-0 truncate font-mono text-xs text-muted-foreground sm:w-28">
              {issue.repoName}#{issue.number}
            </span>
            <span className="min-w-0 flex-1 truncate">{issue.title}</span>
            <span className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground md:inline-flex">
              <ProjectMark name={issue.projectName} />
              {issue.projectName}
            </span>
            <span className="hidden w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block">
              {formatDate(issue.updatedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function RecentActivity() {
  const actor = await requireUser();
  const items = await listRecentActivity(actor, 15);
  return <ActivityFeed items={items} showProject emptyText="Changes to issues, pull requests, wiki pages and documents show up here." />;
}

async function ProjectList() {
  const actor = await requireUser();
  const projects = await listProjects(actor);
  if (projects.length === 0) {
    return (
      <EmptyState
        icon={LayoutList}
        title="No projects yet"
        action={
          actor.role === "admin" ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link href="/projects/new" className={primaryButtonClass}>
                <FolderPlus />
                New project
              </Link>
            </div>
          ) : undefined
        }
      >
        {actor.role === "admin" ? "Create a project and link its GitHub repos." : "An admin creates projects. They show up here."}
      </EmptyState>
    );
  }
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <li key={project.id}>
          <Link
            href={`/projects/${project.slug}`}
            className="flex h-full flex-col gap-1 rounded-lg border px-4 py-3 transition-colors hover:bg-accent/50"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ProjectMark name={project.name} />
              <span className="truncate">{project.name}</span>
            </span>
            <span className="line-clamp-2 text-[13px] text-muted-foreground">{project.description || "No description."}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
