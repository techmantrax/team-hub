import { ExternalLink, GitPullRequest } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, GitHubNotConnected, LoadingState, UserAvatar } from "@/components/common";
import { CiStatus, PullStateIcon, ReviewStatus } from "@/components/pulls/pull-status";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { loadOr404 } from "@/server/http/not-found";
import { getProjectBySlug, listProjectRepos } from "@/server/projects/projects.service";
import { countProjectPulls, listProjectPulls, type PullFilter } from "@/server/pulls/pulls.service";

export const metadata: Metadata = { title: "Pull requests" };

const FILTERS: Array<{ key: PullFilter; label: string }> = [
  { key: "open", label: "Open" },
  { key: "merged", label: "Merged" },
  { key: "closed", label: "Closed" },
  { key: "all", label: "All" },
];

export default function PullsPage({ params, searchParams }: PageProps<"/projects/[slug]/pulls">) {
  return (
    <Suspense fallback={<LoadingState rows={5} />}>
      <Pulls params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Pulls({ params, searchParams }: Pick<PageProps<"/projects/[slug]/pulls">, "params" | "searchParams">) {
  const actor = await requireUser();
  const { slug } = await params;
  const raw = (await searchParams).state;
  const filter = (FILTERS.find((f) => f.key === raw)?.key ?? "open") as PullFilter;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const [pulls, counts, repos] = await Promise.all([
    listProjectPulls(actor, project.id, filter),
    countProjectPulls(actor, project.id),
    listProjectRepos(actor, project.id),
  ]);
  const connection = getGitHubConnection();
  const base = `/projects/${project.slug}`;

  return (
    <div className="space-y-4">
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      <nav aria-label="Pull request state" className="flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "open" ? `${base}/pulls` : `${base}/pulls?state=${f.key}`}
            aria-current={f.key === filter ? "page" : undefined}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
              f.key === filter ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            {f.label}
            <span className="font-normal text-muted-foreground tabular-nums">{counts[f.key]}</span>
          </Link>
        ))}
      </nav>

      {repos.length === 0 ? (
        <EmptyState icon={GitPullRequest} title="No repos linked">
          Link a GitHub repo on the Overview tab. Its pull requests show up here.
        </EmptyState>
      ) : pulls.length === 0 ? (
        <EmptyState icon={GitPullRequest} title={filter === "open" ? "No open pull requests" : "Nothing here"}>
          Pull requests in this project&apos;s repos show up here, with their checks and the issues they close.
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {pulls.map((pull) => (
            <li key={pull.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <PullStateIcon state={pull.state} draft={pull.draft} className="mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <a
                  href={pull.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="group inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
                >
                  {pull.title}
                  <ExternalLink className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden />
                </a>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-mono">
                    {pull.repoName}#{pull.number}
                  </span>
                  <span className="font-mono">
                    {pull.headRef} → {pull.baseRef}
                  </span>
                  {pull.draft ? <span>Draft</span> : null}
                  <ReviewStatus decision={pull.reviewDecision} />
                  {pull.linkedIssueNumbers.length > 0 ? (
                    <span>Closes {pull.linkedIssueNumbers.map((n) => `#${n}`).join(", ")}</span>
                  ) : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <CiStatus ci={pull.ci} withLabel />
                {pull.author ? <UserAvatar person={pull.author} size={20} /> : null}
                <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">{formatDate(pull.updatedAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
