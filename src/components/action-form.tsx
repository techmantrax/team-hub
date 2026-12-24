"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { FormMessage } from "@/components/common/form-message";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/server/http/action-state";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * A form bound to a server action. Renders its fields (children), one submit
 * button that disables while saving, and the action's error/success message.
 * With `confirm`, the person is asked in a dialog before the form is sent.
 * Usable from Server Components: only serialisable props.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  primary = false,
  destructive = false,
  size = "default",
  className = "space-y-3",
  confirm,
  confirmTitle = "Are you sure?",
}: {
  action: Action;
  children?: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  primary?: boolean;
  destructive?: boolean;
  size?: "default" | "sm";
  className?: string;
  confirm?: string;
  confirmTitle?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const [asking, setAsking] = useState(false);
  const confirmed = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (!confirm || confirmed.current) {
          confirmed.current = false;
          return;
        }
        event.preventDefault();
        setAsking(true);
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size={size}
          disabled={pending}
          variant={destructive ? "destructive" : primary ? "default" : "outline"}
        >
          {pending ? pendingLabel : submitLabel}
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
      {confirm ? (
        <ConfirmDialog
          open={asking}
          onOpenChange={setAsking}
          title={confirmTitle}
          description={confirm}
          confirmLabel={submitLabel}
          destructive={destructive}
          onConfirm={() => {
            confirmed.current = true;
            formRef.current?.requestSubmit();
          }}
        />
      ) : null}
    </form>
  );
}
