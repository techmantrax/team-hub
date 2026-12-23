"use client";

import { useActionState, type ReactNode } from "react";
import { FormMessage, buttonClass, primaryButtonClass } from "@/components/ui";
import type { ActionState } from "@/server/http/action-state";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * A form bound to a server action. Renders its fields (children), one submit
 * button that disables while saving, and the action's error/success message.
 * Usable from Server Components: only serialisable props.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  primary = false,
  className = "space-y-3",
  confirm,
}: {
  action: Action;
  children?: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  primary?: boolean;
  className?: string;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {children}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={primary ? primaryButtonClass : buttonClass}>
          {pending ? pendingLabel : submitLabel}
        </button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
