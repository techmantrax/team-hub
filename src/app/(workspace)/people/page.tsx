import type { Metadata } from "next";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { GitHubNotConnected, Loading, PageHeader, UserAvatar, selectClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PageShell } from "@/components/page-shell";
import { changeRoleAction, syncPeopleAction } from "@/actions/people";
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
  const people = await listPeopleWithTeams(actor);
  const isAdmin = actor.role === "admin";
  const connection = getGitHubConnection();

  return (
    <>
      <PageHeader
        title="People"
        description="Everyone in the workspace. Names and pictures come from GitHub."
        actions={
          isAdmin && connection.connected ? (
            <ActionForm
              action={syncPeopleAction}
              submitLabel="Sync from GitHub"
              pendingLabel="Syncing…"
              size="sm"
              className="flex items-center gap-3"
            />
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
                  {isAdmin && person.isActive ? (
                    <ActionForm action={changeRoleAction} submitLabel="Save" size="sm" className="flex items-center gap-2">
                      <input type="hidden" name="personId" value={person.id} />
                      <select
                        name="role"
                        defaultValue={person.role}
                        aria-label={`Role for ${person.login}`}
                        className={cn(selectClass, "h-7 w-28")}
                      >
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </select>
                    </ActionForm>
                  ) : (
                    <Badge variant="outline" className="capitalize">
                      {person.role}
                    </Badge>
                  )}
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
