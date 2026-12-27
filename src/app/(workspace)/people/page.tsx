import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { GitHubNotConnected, Loading, PageHeader, UserAvatar, primaryButtonClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageShell } from "@/components/page-shell";
import { syncPeopleAction } from "@/actions/people";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "People" };

export default function PeoplePage() {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <People />
      </Suspense>
    </PageShell>
  );
}

async function People() {
  const actor = await requireUser();
  const people = (await listPeopleWithTeams(actor)).filter((p) => !p.removed);
  const isAdmin = actor.role === "admin";
  const connection = getGitHubConnection();

  return (
    <>
      <PageHeader
        title="People"
        description="Everyone in the workspace. Names and pictures come from GitHub."
        actions={
          isAdmin ? (
            <div className="flex items-center gap-2">
              {connection.connected ? (
                <ActionForm
                  action={syncPeopleAction}
                  submitLabel="Refresh from GitHub"
                  pendingLabel="Refreshing…"
                  size="sm"
                  className="flex items-center gap-3"
                />
              ) : null}
              <Link href="/settings/members" className={primaryButtonClass}>
                <UserPlus />
                Manage members
              </Link>
            </div>
          ) : null
        }
      />
      {isAdmin && !connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Teams</TableHead>
              <TableHead className="w-48">Role</TableHead>
              <TableHead className="w-48">Last signed in</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((person) => (
              <TableRow key={person.id} className={person.isActive ? "" : "text-muted-foreground"}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <UserAvatar person={person} size={28} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{person.name ?? person.login}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        @{person.login}
                        {person.isActive ? "" : <span className="font-sans"> · no longer active</span>}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{person.teams.join(", ") || "—"}</TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize">
                    {person.role}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {person.lastSeenAt ? formatDateTime(person.lastSeenAt) : "Not yet"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
