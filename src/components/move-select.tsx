"use client";

import { useActionState, useRef } from "react";
import { moveIssueAction } from "@/actions/issues";
import { selectClass } from "@/components/common/classes";
import type { ActionState } from "@/server/http/action-state";
import { cn } from "@/lib/utils";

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
        className={cn(selectClass, "h-7 w-auto pl-2 text-xs")}
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {pending ? <span className="text-xs text-muted-foreground">Moving…</span> : null}
      {state.error ? (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
