"use client";

import { useActionState, useRef } from "react";
import { moveIssueAction } from "@/app/projects/issue-actions";
import type { ActionState } from "@/server/http/action-state";

const OPTIONS = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "review", label: "Review" },
  { value: "done", label: "Done" },
] as const;

/** Column picker on a card: changing it moves the issue on GitHub straight away. */
export function MoveSelect({ projectId, issueId, column }: { projectId: string; issueId: string; column: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(moveIssueAction, {});
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={action} className="flex items-center gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="issueId" value={issueId} />
      <select
        name="column"
        defaultValue={column}
        disabled={pending}
        aria-label="Move to column"
        onChange={() => formRef.current?.requestSubmit()}
        className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-xs text-zinc-700 disabled:opacity-50"
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {pending ? <span className="text-xs text-zinc-500">Moving…</span> : null}
      {state.error ? (
        <span role="alert" className="text-xs text-red-700">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
