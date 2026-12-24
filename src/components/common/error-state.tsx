import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/** A section that failed to load or can't be used. Never shows internals: the message is written for people. */
export function ErrorState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="alert" className="flex gap-3 rounded-lg border bg-surface px-4 py-3">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {children ? <div className="text-[13px] text-muted-foreground">{children}</div> : null}
      </div>
    </div>
  );
}
