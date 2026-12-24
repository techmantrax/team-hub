import { Kanban, ListFilter, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  EmptyState,
  GitHubNotConnected,
  Loading,
  ghostButtonClass,
  inputClass,
  primaryButtonClass,
  selectClass,
  smallButtonClass,
} from "@/components/common";
import { IssueBoard } from "@/components/issues/issue-board";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { getBoard, type BoardFilters } from "@/server/issues/issues.service";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";
import { cn } from "@/lib/utils";

export default function BoardPage({ params, searchParams }: PageProps<"/projects/[slug]/board">) {
  return (
    <PageShell wide>
      <Suspense fallback={<Loading />}>
        <BoardView params={params} searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function BoardView({ params, searchParams }: Pick<PageProps<"/projects/[slug]/board">, "params" | "searchParams">) {
  const actor = await requireUser();
  const { slug } = await params;
  const query = await searchParams;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));

  const assigneeParam = one(query.assignee);
  const filters: BoardFilters = {
    assignee: assigneeParam === "none" ? "none" : assigneeParam ? Number(assigneeParam) : undefined,
    repoId: one(query.repo),
    q: one(query.q),
  };
  const [board, repos, people] = await Promise.all([
    getBoard(actor, project.id, filters),
    listProjectRepos(actor, project.id),
    listPeopleWithTeams(actor),
  ]);
  const connection = getGitHubConnection();
  const filtered = Boolean(filters.assignee || filters.repoId || filters.q);

  return (
    <div className="space-y-5">
      <ProjectNav
        project={project}
        active="board"
        actions={
          repos.length > 0 ? (
            <Link href={`/projects/${project.slug}/issues/new`} className={primaryButtonClass}>
              <Plus />
              New issue
            </Link>
          ) : null
        }
      />
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}

      <form className="flex flex-wrap items-center gap-2" action={`/projects/${project.slug}/board`}>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            name="q"
            defaultValue={filters.q}
            placeholder="Search title or #number"
            aria-label="Search issues"
            className={cn(inputClass, "h-8 w-60 pl-8")}
          />
        </div>
        <select name="assignee" defaultValue={assigneeParam ?? ""} aria-label="Assignee" className={cn(selectClass, "w-44")}>
          <option value="">Anyone</option>
          <option value="none">Unassigned</option>
          {people
            .filter((p) => p.isActive && p.githubId > 0)
            .map((p) => (
              <option key={p.githubId} value={p.githubId}>
                {p.name ?? p.login}
              </option>
            ))}
        </select>
        {repos.length > 1 ? (
          <select name="repo" defaultValue={filters.repoId ?? ""} aria-label="Repo" className={cn(selectClass, "w-40")}>
            <option value="">All repos</option>
            {repos.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        ) : null}
        <button type="submit" className={smallButtonClass}>
          <ListFilter />
          Filter
        </button>
        {filtered ? (
          <Link href={`/projects/${project.slug}/board`} className={cn(ghostButtonClass, "h-7 text-muted-foreground")}>
            <X />
            Clear
          </Link>
        ) : null}
      </form>

      {repos.length === 0 ? (
        <EmptyState icon={Kanban} title="No repos linked">
          Link a GitHub repo on the Overview tab. Its issues fill this board.
        </EmptyState>
      ) : (
        <IssueBoard
          projectId={project.id}
          slug={project.slug}
          doneShownSince={board.doneShownSince}
          initial={{ todo: board.todo, in_progress: board.in_progress, review: board.review, done: board.done }}
        />
      )}
    </div>
  );
}
