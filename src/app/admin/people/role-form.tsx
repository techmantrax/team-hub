"use client";

import { useActionState } from "react";
import { changeRoleAction, type RoleFormState } from "@/app/admin/people/actions";

export function RoleForm({ personId, role, isSelf }: { personId: string; role: "admin" | "member"; isSelf: boolean }) {
  const [state, action, pending] = useActionState<RoleFormState, FormData>(changeRoleAction, {});

  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="personId" value={personId} />
      <select
        name="role"
        defaultValue={role}
        aria-label="Role"
        className="rounded border border-zinc-300 bg-white px-2 py-1 text-sm"
      >
        <option value="member">Member</option>
        <option value="admin">Admin</option>
      </select>
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-zinc-300 px-2 py-1 text-sm hover:bg-zinc-100 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      {isSelf ? <span className="text-xs text-zinc-500">you</span> : null}
      {state.error ? (
        <span role="alert" className="text-xs text-zinc-900">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
