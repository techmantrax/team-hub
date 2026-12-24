import { Users } from "lucide-react";
import Link from "next/link";
import { IssueStatusIcon } from "@/components/issues/issue-status";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Suspense } from "react";
import { UserAvatar, Notice } from "@/components/common";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import { EmptyState, Loading } from "@/components/common";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { loadOr404 } from "@/server/http/not-found";
import { getWorkload } from "@/server/issues/issues.service";
import { COLUMN_TITLES } from "@/server/issues/status";
import { getProjectBySlug } from "@/server/projects/projects.service";

export default function WorkloadPage({ params }: PageProps<"/projects/[slug]/people">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <Workload params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Workload({ params }: Pick<PageProps<"/projects/[slug]/people">, "params">) {
  const actor = await requireUser();
  const { slug } = await params;
  const project = await loadOr404(() => getProjectBySlug(actor, slug));
  const { people, unassignedOpen } = await getWorkload(actor, project.id);

  return (
    <div className="space-y-6">
      <ProjectNav project={project} active="people" />
      {unassignedOpen > 0 ? (
        <Notice>
          <Link href={`/projects/${project.slug}/board?assignee=none`} className="text-foreground underline underline-offset-2">
            {unassignedOpen} open {unassignedOpen === 1 ? "issue has" : "issues have"} no one assigned
          </Link>
          .
        </Notice>
      ) : null}
      {people.length === 0 ? (
        <EmptyState icon={Users} title="Nobody is assigned yet">
          People show up here once issues in this project are assigned to them on GitHub or the board.
        </EmptyState>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="w-20 text-right">{COLUMN_TITLES.todo}</TableHead>
                <TableHead className="w-24 text-right">{COLUMN_TITLES.in_progress}</TableHead>
                <TableHead className="w-20 text-right">{COLUMN_TITLES.review}</TableHead>
                <TableHead className="w-28 text-right">Done, 14 days</TableHead>
                <TableHead className="pl-6">Working on</TableHead>
                <TableHead className="w-44">Last activity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((w) => (
                <TableRow key={w.person.githubId} className="align-top">
                  <TableCell>
                    <Link
                      href={`/projects/${project.slug}/board?assignee=${w.person.githubId}`}
                      className="inline-flex items-center gap-2 font-medium hover:underline"
                    >
                      <UserAvatar person={w.person} size={22} />
                      {w.person.login}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{w.counts.todo}</TableCell>
                  <TableCell className="text-right tabular-nums">{w.counts.in_progress}</TableCell>
                  <TableCell className="text-right tabular-nums">{w.counts.review}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{w.doneLast14Days}</TableCell>
                  <TableCell className="max-w-0 pl-6 whitespace-normal">
                    {w.active.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <ul className="space-y-1">
                        {w.active.slice(0, 5).map((card) => (
                          <li key={card.id} className="flex items-center gap-2">
                            <IssueStatusIcon column={card.column} />
                            <Link href={`/projects/${project.slug}/issues/${card.id}`} className="truncate hover:underline">
                              <span className="font-mono text-xs text-muted-foreground">#{card.number}</span> {card.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {w.lastActivityAt ? formatDateTime(w.lastActivityAt) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
