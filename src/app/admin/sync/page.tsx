import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { PageShell } from "@/components/page-shell";
import { EmptyState, GitHubNotConnected, Loading } from "@/components/ui";
import { retryDeliveryAction, retryLabelsAction } from "@/app/admin/sync/actions";
import { resyncRepoAction } from "@/app/projects/actions";
import { formatDateTime } from "@/lib/format";
import { requireAdminPage } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { jobsMode } from "@/server/jobs/dispatch";
import { listRecentSyncEvents } from "@/server/sync/sync-log";
import { getRepoHealth, listFailedDeliveries } from "@/server/sync/sync-status.service";

const STATE = { not_started: "Not imported", importing: "Importing…", ok: "In sync", failed: "Import failed" } as const;

export default function SyncPage({ searchParams }: PageProps<"/admin/sync">) {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <SyncStatus searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function SyncStatus({ searchParams }: Pick<PageProps<"/admin/sync">, "searchParams">) {
  const actor = await requireAdminPage();
  const onlyFailed = (await searchParams).failed === "1";
  const [repos, deliveries, events] = await Promise.all([
    getRepoHealth(actor),
    listFailedDeliveries(actor),
    listRecentSyncEvents(actor, { onlyFailed, limit: 100 }),
  ]);
  const connection = getGitHubConnection();

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Sync</h1>
        <p className="text-sm text-zinc-600">
          Background jobs: {jobsMode() === "inngest" ? "Inngest" : "inline (no Inngest configured; fine locally only)"}.
        </p>
        {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Repos</h2>
        {repos.length === 0 ? (
          <EmptyState>No repos are linked to a project yet.</EmptyState>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="py-2 font-medium">Repo</th>
                <th className="py-2 font-medium">State</th>
                <th className="py-2 font-medium">Last import</th>
                <th className="py-2 font-medium">Last webhook</th>
                <th className="py-2 text-right font-medium">Failures (7 days)</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {repos.map((r) => (
                <tr key={r.repoId} className="border-b border-zinc-100 align-top">
                  <td className="py-3">
                    <div className="font-medium">{r.fullName}</div>
                    <Link href={`/projects/${r.projectSlug}`} className="text-zinc-500 hover:underline">
                      {r.projectName}
                    </Link>
                  </td>
                  <td className={`py-3 ${r.syncState === "failed" || !r.labelsReady ? "font-semibold text-red-700" : ""}`}>
                    {STATE[r.syncState]}
                    {r.labelsReady ? "" : " · labels missing"}
                  </td>
                  <td className="py-3 text-zinc-600">{r.lastSyncedAt ? formatDateTime(r.lastSyncedAt) : "—"}</td>
                  <td className="py-3 text-zinc-600">{r.lastWebhookAt ? formatDateTime(r.lastWebhookAt) : "—"}</td>
                  <td className="py-3 text-right tabular-nums">{r.failuresLast7Days}</td>
                  <td className="space-y-1 py-3 pl-4">
                    <ActionForm action={resyncRepoAction} submitLabel="Sync now" pendingLabel="Starting…" className="flex items-center gap-2">
                      <input type="hidden" name="repoId" value={r.repoId} />
                      <input type="hidden" name="since" value={r.lastSyncedAt?.toISOString() ?? ""} />
                    </ActionForm>
                    {!r.labelsReady ? (
                      <ActionForm action={retryLabelsAction} submitLabel="Fix labels" pendingLabel="Fixing…" className="flex items-center gap-2">
                        <input type="hidden" name="repoId" value={r.repoId} />
                      </ActionForm>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Webhooks not processed</h2>
        {deliveries.length === 0 ? (
          <p className="text-sm text-zinc-500">None. Every webhook from GitHub was handled.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.deliveryId} className="border-b border-zinc-100 align-top">
                  <td className="whitespace-nowrap py-2 pr-4 text-zinc-600">{formatDateTime(d.receivedAt)}</td>
                  <td className="py-2 pr-4">
                    {d.event}
                    {d.action ? `.${d.action}` : ""}
                  </td>
                  <td className="py-2 pr-4 text-zinc-600">
                    {d.error ?? "—"} · {d.attempts} {d.attempts === 1 ? "attempt" : "attempts"}
                  </td>
                  <td className="py-2">
                    <ActionForm action={retryDeliveryAction} submitLabel="Retry" pendingLabel="…" className="flex items-center gap-2">
                      <input type="hidden" name="deliveryId" value={d.deliveryId} />
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Log</h2>
          <Link href={onlyFailed ? "/admin/sync" : "/admin/sync?failed=1"} className="text-sm text-zinc-600 underline">
            {onlyFailed ? "Show everything" : "Show failures only"}
          </Link>
        </div>
        {events.length === 0 ? (
          <EmptyState>{onlyFailed ? "No failures." : "Nothing has synced yet."}</EmptyState>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody>
              {events.map((event) => (
                <tr key={event.id} className="border-b border-zinc-100 align-top">
                  <td className="whitespace-nowrap py-2 pr-4 text-zinc-600">{formatDateTime(event.createdAt)}</td>
                  <td className="py-2 pr-4">
                    {event.kind} <span className="text-zinc-500">({event.direction === "in" ? "from GitHub" : "to GitHub"})</span>
                  </td>
                  <td className="py-2 pr-4 text-zinc-600">{event.subject ?? "—"}</td>
                  <td className="py-2">
                    <span className={event.status === "failed" ? "font-semibold text-red-700" : "text-zinc-700"}>
                      {event.status === "failed" ? "Failed" : "OK"}
                    </span>
                    <span className="text-zinc-600"> · {event.message}</span>
                    {event.error ? <div className="text-xs text-zinc-500">{event.error}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
