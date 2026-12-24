import { ArrowDownLeft, ArrowUpRight, FolderGit2, Webhook } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { resyncRepoAction } from "@/actions/projects";
import { retryDeliveryAction, retryLabelsAction } from "@/actions/sync";
import { ActionForm } from "@/components/action-form";
import { EmptyState, GitHubNotConnected, LoadingState, SectionHeader, ghostButtonClass } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireAdminPage } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { jobsMode } from "@/server/jobs/dispatch";
import { listRecentSyncEvents } from "@/server/sync/sync-log";
import { getRepoHealth, listFailedDeliveries } from "@/server/sync/sync-status.service";
import { PRODUCT_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: "Synchronization" };

const STATE = { not_started: "Not imported", importing: "Importing…", ok: "In sync", failed: "Import failed" } as const;
const STATE_DOT = {
  not_started: "bg-muted-foreground/50",
  importing: "bg-warning",
  ok: "bg-success",
  failed: "bg-destructive",
} as const;

export default function SyncPage({ searchParams }: PageProps<"/settings/synchronization">) {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <SyncStatus searchParams={searchParams} />
    </Suspense>
  );
}

async function SyncStatus({ searchParams }: Pick<PageProps<"/settings/synchronization">, "searchParams">) {
  const actor = await requireAdminPage();
  const onlyFailed = (await searchParams).failed === "1";
  const [repos, deliveries, events] = await Promise.all([
    getRepoHealth(actor),
    listFailedDeliveries(actor),
    listRecentSyncEvents(actor, { onlyFailed, limit: 100 }),
  ]);
  const connection = getGitHubConnection();

  return (
    <>
      <div className="space-y-3">
        <p className="text-[13px] text-muted-foreground">
          GitHub issues sync into {PRODUCT_NAME} through webhooks, a nightly catch-up at 02:00 IST, and manual syncs. Background jobs:{" "}
          <span className="text-foreground">
            {jobsMode() === "inngest" ? "Inngest" : "inline (no Inngest configured; fine locally only)"}
          </span>
          .
        </p>
        {!connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}
      </div>

      <section className="space-y-3">
        <SectionHeader title="Repositories" />
        {repos.length === 0 ? (
          <EmptyState icon={FolderGit2} title="No repos linked">
            Link a repo on a project&apos;s Overview tab.
          </EmptyState>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Repo</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Last import</TableHead>
                  <TableHead>Last webhook</TableHead>
                  <TableHead className="text-right">Failures, 7 days</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {repos.map((r) => {
                  const problem = r.syncState === "failed" || !r.labelsReady;
                  return (
                    <TableRow key={r.repoId} className="align-top">
                      <TableCell>
                        <div className="font-mono text-[13px] font-medium">{r.fullName}</div>
                        <Link href={`/projects/${r.projectSlug}`} className="text-xs text-muted-foreground hover:underline">
                          {r.projectName}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <span className={cn("inline-flex items-center gap-1.5", problem && "font-medium text-destructive")}>
                          <span
                            aria-hidden
                            className={cn("size-1.5 rounded-full", r.labelsReady ? STATE_DOT[r.syncState] : "bg-destructive")}
                          />
                          {STATE[r.syncState]}
                          {r.labelsReady ? "" : " · labels missing"}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {r.lastSyncedAt ? formatDateTime(r.lastSyncedAt) : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {r.lastWebhookAt ? formatDateTime(r.lastWebhookAt) : "—"}
                      </TableCell>
                      <TableCell className={cn("text-right tabular-nums", r.failuresLast7Days > 0 && "text-destructive")}>
                        {r.failuresLast7Days}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1.5">
                          {!r.labelsReady ? (
                            <ActionForm
                              action={retryLabelsAction}
                              submitLabel="Fix labels"
                              pendingLabel="Fixing…"
                              size="sm"
                              className="flex items-center gap-2"
                            >
                              <input type="hidden" name="repoId" value={r.repoId} />
                            </ActionForm>
                          ) : null}
                          <ActionForm
                            action={resyncRepoAction}
                            submitLabel="Sync now"
                            pendingLabel="Starting…"
                            size="sm"
                            className="flex items-center gap-2"
                          >
                            <input type="hidden" name="repoId" value={r.repoId} />
                            <input type="hidden" name="since" value={r.lastSyncedAt?.toISOString() ?? ""} />
                          </ActionForm>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <SectionHeader title="Webhooks not processed" description="Deliveries from GitHub that failed. Retry runs them again." />
        {deliveries.length === 0 ? (
          <EmptyState icon={Webhook}>None. Every webhook from GitHub was handled.</EmptyState>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableBody>
                {deliveries.map((d) => (
                  <TableRow key={d.deliveryId} className="align-top">
                    <TableCell className="w-44 text-muted-foreground">{formatDateTime(d.receivedAt)}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {d.event}
                      {d.action ? `.${d.action}` : ""}
                    </TableCell>
                    <TableCell className="max-w-0 truncate text-muted-foreground">
                      {d.error ?? "—"} · {d.attempts} {d.attempts === 1 ? "attempt" : "attempts"}
                    </TableCell>
                    <TableCell className="w-24 text-right">
                      <ActionForm
                        action={retryDeliveryAction}
                        submitLabel="Retry"
                        pendingLabel="Retrying…"
                        size="sm"
                        className="flex justify-end gap-2"
                      >
                        <input type="hidden" name="deliveryId" value={d.deliveryId} />
                      </ActionForm>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <SectionHeader
          title="Log"
          description="Every import, webhook and write to GitHub, newest first. Kept for 90 days."
          actions={
            <Link
              href={onlyFailed ? "/settings/synchronization" : "/settings/synchronization?failed=1"}
              className={cn(ghostButtonClass, "h-7 text-muted-foreground")}
            >
              {onlyFailed ? "Show everything" : "Show failures only"}
            </Link>
          }
        />
        {events.length === 0 ? (
          <EmptyState>{onlyFailed ? "No failures." : "Nothing has synced yet."}</EmptyState>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableBody>
                {events.map((event) => (
                  <TableRow key={event.id} className="align-top">
                    <TableCell className="w-44 text-muted-foreground">{formatDateTime(event.createdAt)}</TableCell>
                    <TableCell className="w-56">
                      <span className="inline-flex items-center gap-1.5">
                        {event.direction === "in" ? (
                          <ArrowDownLeft className="size-3.5 text-muted-foreground" aria-label="From GitHub" />
                        ) : (
                          <ArrowUpRight className="size-3.5 text-muted-foreground" aria-label="To GitHub" />
                        )}
                        <span className="font-mono text-xs">{event.kind}</span>
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{event.subject ?? "—"}</TableCell>
                    <TableCell className="max-w-0 whitespace-normal">
                      <span className={event.status === "failed" ? "font-medium text-destructive" : ""}>
                        {event.status === "failed" ? "Failed" : "OK"}
                      </span>
                      <span className="text-muted-foreground"> · {event.message}</span>
                      {event.error ? <div className="text-xs text-muted-foreground">{event.error}</div> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
