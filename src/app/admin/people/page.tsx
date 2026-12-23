import Image from "next/image";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { requireAdminPage } from "@/server/auth/current-user";
import { listPeople } from "@/server/people/people.service";
import { RoleForm } from "@/app/admin/people/role-form";

export default function PeoplePage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl px-6 py-10">
        <h1 className="mb-6 text-xl font-semibold">People</h1>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <PeopleTable />
        </Suspense>
      </main>
    </>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

async function PeopleTable() {
  const actor = await requireAdminPage();
  const people = await listPeople(actor);

  return (
    <table className="w-full text-left text-sm">
      <thead className="border-b border-zinc-200 text-zinc-500">
        <tr>
          <th className="py-2 font-medium">Person</th>
          <th className="py-2 font-medium">Role</th>
          <th className="py-2 font-medium">Last signed in</th>
        </tr>
      </thead>
      <tbody>
        {people.map((person) => (
          <tr key={person.id} className="border-b border-zinc-100">
            <td className="py-3">
              <div className="flex items-center gap-3">
                {person.avatarUrl ? (
                  <Image src={person.avatarUrl} alt="" width={28} height={28} className="rounded-full" />
                ) : null}
                <div>
                  <div className="font-medium">{person.name ?? person.login}</div>
                  <div className="text-zinc-500">@{person.login}</div>
                </div>
              </div>
            </td>
            <td className="py-3">
              <RoleForm personId={person.id} role={person.role} isSelf={person.id === actor.id} />
            </td>
            <td className="py-3 text-zinc-600">
              {person.lastSeenAt ? dateFormat.format(person.lastSeenAt) : "Not yet"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
