import { Suspense } from "react";
import { EmptyState, GitHubNotConnected, Loading } from "@/components/ui";
import { PageShell } from "@/components/page-shell";
import { formatDateTime } from "@/lib/format";
import { requireAdminPage } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { listRecentSyncEvents } from "@/server/sync/sync-log";

export default function SyncPage() {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <SyncLog />
      </Suspense>
    </PageShell>
  );
}

async function SyncLog() {
  const actor = await requireAdminPage();
  const events = await listRecentSyncEvents(actor, { limit: 100 });
  const connection = getGitHubConnection();

  return (
    <section className="space-y-6">
      <h1 className="text-xl font-semibold">Sync</h1>
      {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Recent activity</h2>
      {events.length === 0 ? (
        <EmptyState>Nothing has synced yet.</EmptyState>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-zinc-500">
            <tr>
              <th className="py-2 font-medium">When</th>
              <th className="py-2 font-medium">What</th>
              <th className="py-2 font-medium">Where</th>
              <th className="py-2 font-medium">Result</th>
            </tr>
          </thead>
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
  );
}
