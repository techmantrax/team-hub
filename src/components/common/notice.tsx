import { Info } from "lucide-react";
import type { ReactNode } from "react";

/** A neutral note about the page, e.g. "GitHub is not connected yet". */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg border bg-surface px-4 py-3 text-[13px] text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}
