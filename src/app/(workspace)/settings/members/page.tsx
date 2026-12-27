import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { inviteMemberAction, removeMemberAction, revokeInvitationAction } from "@/actions/members";
import { changeRoleAction } from "@/actions/people";
import { ActionForm } from "@/components/action-form";
import { EmptyState, LoadingState, SectionHeader, UserAvatar, inputClass, labelClass, selectClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PRODUCT_NAME } from "@/lib/brand";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireAdminPage } from "@/server/auth/current-user";
import { getEnv } from "@/server/config/env";
import { listPendingInvitations } from "@/server/people/invitations.service";
import { listPeople } from "@/server/people/people.service";

export const metadata: Metadata = { title: "Members" };

export default function MembersPage() {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <Members />
    </Suspense>
  );
}

async function Members() {
  const admin = await requireAdminPage();
  const env = getEnv();
  const [invitations, people] = await Promise.all([listPendingInvitations(admin), listPeople(admin)]);
  const members = people.filter((p) => !p.removed && p.githubId > 0);
  const removed = people.filter((p) => p.removed);
  const signInUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/login`;
  const isFirstAdmin = (login: string) => env.BOOTSTRAP_ADMIN_LOGINS.includes(login.toLowerCase());

  return (
    <>
      <section className="space-y-3">
        <SectionHeader
          title="Invite someone"
          description={
            <>
              Add their GitHub username. No email is sent: send them the sign-in link,{" "}
              <span className="font-mono text-xs text-foreground">{signInUrl}</span>, and they sign in with that GitHub account.
            </>
          }
        />
        <ActionForm
          action={inviteMemberAction}
          submitLabel="Invite"
          pendingLabel="Checking with GitHub…"
          primary
          className="space-y-3"
        >
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-56 flex-1 space-y-1.5">
              <span className={labelClass}>GitHub username</span>
              <span className="relative block">
                <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-[13px] text-muted-foreground">
                  @
                </span>
                <input
                  name="login"
                  required
                  maxLength={40}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="username"
                  className={cn(inputClass, "pl-6 font-mono")}
                />
              </span>
            </label>
            <label className="w-36 space-y-1.5">
              <span className={labelClass}>Role</span>
              <select name="role" defaultValue="member" className={selectClass}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </label>
          </div>
        </ActionForm>
      </section>

      <section className="space-y-3">
        <SectionHeader title="Pending invitations" description="Invited, but not signed in yet." />
        {invitations.length === 0 ? (
          <EmptyState icon={UserPlus}>No pending invitations.</EmptyState>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableBody>
                {invitations.map((invite) => (
                  <TableRow key={invite.id}>
                    <TableCell>
                      <span className="flex items-center gap-2.5">
                        <UserAvatar person={{ login: invite.login, avatarUrl: invite.avatarUrl }} size={24} />
                        <span className="font-mono text-[13px]">@{invite.login}</span>
                      </span>
                    </TableCell>
                    <TableCell className="w-28">
                      <Badge variant="outline" className="capitalize">
                        {invite.role}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      Invited by {invite.invitedByLogin} · {formatDate(invite.createdAt)}
                    </TableCell>
                    <TableCell className="w-28 text-right">
                      <ActionForm
                        action={revokeInvitationAction}
                        submitLabel="Revoke"
                        pendingLabel="Revoking…"
                        size="sm"
                        destructive
                        className="flex justify-end"
                        confirmTitle={`Revoke the invitation for ${invite.login}?`}
                        confirm="They won't be able to sign in. You can invite them again later."
                      >
                        <input type="hidden" name="invitationId" value={invite.id} />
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
        <SectionHeader title="Members" description={`Everyone who can sign in to ${PRODUCT_NAME}.`} />
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="w-56">Role</TableHead>
                <TableHead className="w-48">Last signed in</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-[13px] text-muted-foreground">
                    Nobody has signed in yet. Invite people above; they show up here after their first sign-in.
                  </TableCell>
                </TableRow>
              ) : null}
              {members.map((person) => {
                const self = person.id === admin.id;
                const firstAdmin = isFirstAdmin(person.login);
                return (
                  <TableRow key={person.id} className={person.isActive ? "" : "text-muted-foreground"}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <UserAvatar person={person} size={28} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 truncate font-medium">
                            {person.name ?? person.login}
                            {self ? <Badge variant="outline">You</Badge> : null}
                            {firstAdmin ? <Badge variant="outline">First admin</Badge> : null}
                          </div>
                          <div className="font-mono text-xs text-muted-foreground">
                            @{person.login}
                            {person.isActive ? "" : <span className="font-sans"> · no longer in the GitHub org</span>}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {firstAdmin ? (
                        <Badge variant="outline">Admin</Badge>
                      ) : (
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
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {person.lastSeenAt ? formatDateTime(person.lastSeenAt) : "Not yet"}
                    </TableCell>
                    <TableCell className="text-right">
                      {self || firstAdmin ? null : (
                        <ActionForm
                          action={removeMemberAction}
                          submitLabel="Remove"
                          pendingLabel="Removing…"
                          size="sm"
                          destructive
                          className="flex justify-end"
                          confirmTitle={`Remove ${person.login} from the workspace?`}
                          confirm="They're signed out straight away and can't sign in again unless you invite them again. Their history stays."
                        >
                          <input type="hidden" name="personId" value={person.id} />
                        </ActionForm>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      {removed.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Removed" description="People an admin removed. They can't sign in until they're invited again." />
          <div className="rounded-lg border">
            <Table>
              <TableBody>
                {removed.map((person) => (
                  <TableRow key={person.id} className="text-muted-foreground">
                    <TableCell>
                      <span className="flex items-center gap-2.5">
                        <UserAvatar person={person} size={24} />
                        <span className="font-mono text-[13px]">@{person.login}</span>
                      </span>
                    </TableCell>
                    <TableCell className="w-40 text-right">
                      <ActionForm
                        action={inviteMemberAction}
                        submitLabel="Invite again"
                        pendingLabel="Inviting…"
                        size="sm"
                        className="flex justify-end"
                      >
                        <input type="hidden" name="login" value={person.login} />
                        <input type="hidden" name="role" value="member" />
                      </ActionForm>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </>
  );
}
