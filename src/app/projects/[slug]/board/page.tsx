import Link from "next/link";
import { Suspense } from "react";
import { AvatarRow } from "@/components/avatars";
import { MoveSelect } from "@/components/move-select";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import { GitHubNotConnected, Loading, buttonClass, inputClass, primaryButtonClass } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { getBoard, type BoardFilters, type IssueCard } from "@/server/issues/issues.service";
import { COLUMNS, COLUMN_TITLES, isStatusLabel } from "@/server/issues/status";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";

export default function BoardPage({ params, searchParams }: PageProps<"/projects/[slug]/board">) {
  return (
    <PageShell>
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
    <div className="space-y-6">
      <ProjectNav project={project} active="board" />
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex flex-wrap items-end gap-2 text-sm" action={`/projects/${project.slug}/board`}>
          <input name="q" defaultValue={filters.q} placeholder="Search title or #number" className={`${inputClass} w-56`} />
          <select name="assignee" defaultValue={assigneeParam ?? ""} aria-label="Assignee" className={`${inputClass} w-44`}>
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
            <select name="repo" defaultValue={filters.repoId ?? ""} aria-label="Repo" className={`${inputClass} w-40`}>
              <option value="">All repos</option>
              {repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          ) : null}
          <button type="submit" className={buttonClass}>
            Filter
          </button>
          {filtered ? (
            <Link href={`/projects/${project.slug}/board`} className="px-2 py-1.5 text-zinc-600 hover:text-zinc-900">
              Clear
            </Link>
          ) : null}
        </form>
        {repos.length > 0 ? (
          <Link href={`/projects/${project.slug}/issues/new`} className={primaryButtonClass}>
            New issue
          </Link>
        ) : null}
      </div>

      {repos.length === 0 ? (
        <p className="text-sm text-zinc-500">Link a GitHub repo on the Overview tab to fill this board.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {COLUMNS.map((column) => (
            <section key={column} className="min-w-0 space-y-2">
              <h2 className="flex items-baseline justify-between text-sm font-semibold">
                {COLUMN_TITLES[column]}
                <span className="font-normal text-zinc-500">{board[column].length}</span>
              </h2>
              {column === "done" ? (
                <p className="text-xs text-zinc-500">Closed since {formatDate(board.doneShownSince)}</p>
              ) : null}
              <ul className="space-y-2">
                {board[column].map((card) => (
                  <Card key={card.id} card={card} projectId={project.id} slug={project.slug} showRepo={repos.length > 1} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function Card({ card, projectId, slug, showRepo }: { card: IssueCard; projectId: string; slug: string; showRepo: boolean }) {
  const labels = card.labels.filter((l) => !isStatusLabel(l.name));
  return (
    <li className="space-y-2 rounded border border-zinc-200 bg-white p-3 text-sm">
      <Link href={`/projects/${slug}/issues/${card.id}`} className="block hover:underline">
        <span className="text-zinc-500">
          #{card.number}
          {showRepo ? ` · ${card.repoName}` : ""}
        </span>{" "}
        {card.title}
      </Link>
      {labels.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {labels.map((l) => (
            <span key={l.name} className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-700">
              {l.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <AvatarRow people={card.assignees} />
        <div className="flex items-center gap-2">
          {card.commentsCount > 0 ? <span className="text-xs text-zinc-500">{card.commentsCount} comments</span> : null}
          <MoveSelect projectId={projectId} issueId={card.id} column={card.column} />
        </div>
      </div>
    </li>
  );
}
