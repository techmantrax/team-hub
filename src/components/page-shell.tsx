import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Content column of a page inside the workspace shell. `wide` lets boards and tables use the full width. */
export function PageShell({ children, wide = false, className }: { children: ReactNode; wide?: boolean; className?: string }) {
  return <div className={cn("mx-auto w-full space-y-6", wide ? "max-w-none" : "max-w-5xl", className)}>{children}</div>;
}
