import { Bell } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { markAllReadAction } from "@/actions/notifications";
import { ActionForm } from "@/components/action-form";
import { ActivitySubjectLink } from "@/components/activity/activity-feed";
import { REASON_TEXT, activityVerb } from "@/components/activity/activity-text";
import { EmptyState, LoadingState, PageHeader, UserAvatar } from "@/components/common";
import { PageShell } from "@/components/page-shell";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listNotifications } from "@/server/activity/activity.service";
import { requireUser } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  return (
    <PageShell>
      <PageHeader
        title="Notifications"
        description="Issues assigned to you, comments on your issues, mentions and review requests. Kept for 90 days."
      />
      <Suspense fallback={<LoadingState rows={5} />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Inbox({ searchParams }: Pick<PageProps<"/notifications">, "searchParams">) {
  const actor = await requireUser();
  const showAll = (await searchParams).show === "all";
  const items = await listNotifications(actor, { unreadOnly: !showAll, limit: 100 });
  const now = new Date();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Which notifications" className="flex gap-1">
          {[
            { key: false, label: "Unread", href: "/notifications" },
            { key: true, label: "All", href: "/notifications?show=all" },
          ].map((tab) => (
            <Link
              key={tab.label}
              href={tab.href}
              aria-current={tab.key === showAll ? "page" : undefined}
              className={cn(
                "inline-flex h-7 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors",
                tab.key === showAll
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <ActionForm
          action={markAllReadAction}
          submitLabel="Mark all as read"
          pendingLabel="Marking…"
          size="sm"
          className="flex items-center gap-2"
        />
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Bell} title={showAll ? "No notifications" : "You're all caught up"}>
          {showAll ? "When someone assigns you, mentions you or comments on your issues, it shows up here." : "Nothing unread."}
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((n) => (
            <li key={n.id} className={cn("flex items-start gap-3 px-4 py-3 text-[13px]", !n.readAt && "bg-accent/30")}>
              <span
                aria-hidden
                className={cn("mt-2 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")}
              />
              {n.activity.actor ? <UserAvatar person={n.activity.actor} size={20} /> : null}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {REASON_TEXT[n.reason]} · {n.activity.project.name}
                  {n.readAt ? null : <span className="sr-only"> (unread)</span>}
                </p>
                <p className="leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">{n.activity.actor?.login ?? "Someone"}</span>{" "}
                  {activityVerb(n.activity)}{" "}
                  {/* A plain link: the route marks it read and redirects, which needs a full request. */}
                  <a href={`/notifications/${n.id}/open`} className="hover:underline">
                    <ActivitySubjectLink item={{ ...n.activity, href: null }} />
                  </a>
                </p>
                {n.activity.kind === "issue_commented" && n.activity.detail ? (
                  <p className="line-clamp-2 text-xs text-muted-foreground">{n.activity.detail.split("\n<sub>")[0]}</p>
                ) : null}
              </div>
              <time
                dateTime={n.at.toISOString()}
                title={formatDateTime(n.at)}
                className="shrink-0 text-xs tabular-nums text-muted-foreground"
              >
                {formatRelative(n.at, now)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
