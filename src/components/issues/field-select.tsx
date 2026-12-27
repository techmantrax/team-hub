"use client";

import { useActionState, useRef } from "react";
import { setIssueFieldAction } from "@/actions/issues";
import { selectClass } from "@/components/common/classes";
import type { ActionState } from "@/server/http/action-state";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

/** Type or priority picker: changing it relabels the issue on GitHub straight away. */
export function FieldSelect({
  projectId,
  issueId,
  field,
  value,
  options,
  emptyLabel,
  compact = false,
}: {
  projectId: string;
  issueId: string;
  field: "type" | "priority";
  value: string | null;
  options: Option[];
  emptyLabel: string;
  compact?: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setIssueFieldAction, {});
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={action} className="flex items-center gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="issueId" value={issueId} />
      <input type="hidden" name="field" value={field} />
      <select
        name="value"
        defaultValue={value ?? ""}
        disabled={pending}
        aria-label={field === "type" ? "Type" : "Priority"}
        onChange={() => formRef.current?.requestSubmit()}
        className={cn(selectClass, compact ? "h-7 w-auto pl-2 text-xs" : "h-8 w-full text-[13px]")}
      >
        <option value="">{emptyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {pending ? <span className="text-xs text-muted-foreground">Saving…</span> : null}
      {state.error ? (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
