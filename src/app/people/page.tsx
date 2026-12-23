import Image from "next/image";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { GitHubNotConnected, Loading } from "@/components/ui";
import { PageShell } from "@/components/page-shell";
import { changeRoleAction, syncPeopleAction } from "@/app/people/actions";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { listPeopleWithTeams } from "@/server/people/people.service";
import { formatDateTime } from "@/lib/format";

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
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">People</h1>
        {isAdmin && connection.connected ? (
          <ActionForm action={syncPeopleAction} submitLabel="Sync from GitHub" pendingLabel="Syncing…" className="flex items-center gap-3" />
        ) : null}
      </div>
      {isAdmin && !connection.connected ? <GitHubNotConnected missing={connection.missing} /> : null}

      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 text-zinc-500">
          <tr>
            <th className="py-2 font-medium">Person</th>
            <th className="py-2 font-medium">Teams</th>
            <th className="py-2 font-medium">Role</th>
            <th className="py-2 font-medium">Last signed in</th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.id} className={`border-b border-zinc-100 ${person.isActive ? "" : "text-zinc-400"}`}>
              <td className="py-3">
                <div className="flex items-center gap-3">
                  {person.avatarUrl ? (
                    <Image src={person.avatarUrl} alt="" width={28} height={28} className="rounded-full" />
                  ) : (
                    <span className="inline-block h-7 w-7 rounded-full bg-zinc-200" />
                  )}
                  <div>
                    <div className="font-medium">{person.name ?? person.login}</div>
                    <div className="text-zinc-500">
                      @{person.login}
                      {person.isActive ? "" : " · left the org"}
                    </div>
                  </div>
                </div>
              </td>
              <td className="py-3 text-zinc-600">{person.teams.join(", ") || "—"}</td>
              <td className="py-3">
                {isAdmin && person.isActive ? (
                  <ActionForm action={changeRoleAction} submitLabel="Save" className="flex items-center gap-2">
                    <input type="hidden" name="personId" value={person.id} />
                    <select
                      name="role"
                      defaultValue={person.role}
                      aria-label={`Role for ${person.login}`}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-sm"
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </ActionForm>
                ) : (
                  <span className="capitalize">{person.role}</span>
                )}
              </td>
              <td className="py-3 text-zinc-600">{person.lastSeenAt ? formatDateTime(person.lastSeenAt) : "Not yet"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
