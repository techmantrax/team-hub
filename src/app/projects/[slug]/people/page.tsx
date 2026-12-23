import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/avatars";
import { PageShell } from "@/components/page-shell";
import { ProjectNav } from "@/components/project-nav";
import { EmptyState, Loading } from "@/components/ui";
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
        <p className="text-sm text-zinc-600">
          <Link href={`/projects/${project.slug}/board?assignee=none`} className="underline">
            {unassignedOpen} open {unassignedOpen === 1 ? "issue has" : "issues have"} no one assigned
          </Link>
          .
        </p>
      ) : null}
      {people.length === 0 ? (
        <EmptyState>Nobody is assigned to an issue in this project yet.</EmptyState>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-zinc-500">
            <tr>
              <th className="py-2 font-medium">Person</th>
              <th className="py-2 text-right font-medium">{COLUMN_TITLES.todo}</th>
              <th className="py-2 text-right font-medium">{COLUMN_TITLES.in_progress}</th>
              <th className="py-2 text-right font-medium">{COLUMN_TITLES.review}</th>
              <th className="py-2 text-right font-medium">Done (14 days)</th>
              <th className="py-2 pl-6 font-medium">Working on</th>
              <th className="py-2 font-medium">Last activity</th>
            </tr>
          </thead>
          <tbody>
            {people.map((w) => (
              <tr key={w.person.githubId} className="border-b border-zinc-100 align-top">
                <td className="py-3">
                  <Link
                    href={`/projects/${project.slug}/board?assignee=${w.person.githubId}`}
                    className="flex items-center gap-2 hover:underline"
                  >
                    <Avatar person={w.person} size={24} />
                    {w.person.login}
                  </Link>
                </td>
                <td className="py-3 text-right tabular-nums">{w.counts.todo}</td>
                <td className="py-3 text-right tabular-nums">{w.counts.in_progress}</td>
                <td className="py-3 text-right tabular-nums">{w.counts.review}</td>
                <td className="py-3 text-right tabular-nums">{w.doneLast14Days}</td>
                <td className="py-3 pl-6">
                  {w.active.length === 0 ? (
                    <span className="text-zinc-400">—</span>
                  ) : (
                    <ul className="space-y-1">
                      {w.active.slice(0, 5).map((card) => (
                        <li key={card.id}>
                          <Link href={`/projects/${project.slug}/issues/${card.id}`} className="hover:underline">
                            <span className="text-zinc-500">#{card.number}</span> {card.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="whitespace-nowrap py-3 text-zinc-600">{w.lastActivityAt ? formatDateTime(w.lastActivityAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
