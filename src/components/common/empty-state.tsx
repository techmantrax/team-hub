import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** What to show when a list has nothing in it: say why, and what to do next. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon?: LucideIcon;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
      {Icon ? <Icon className="size-5 text-muted-foreground" aria-hidden /> : null}
      {title ? <p className="text-sm font-medium">{title}</p> : null}
      {children ? <div className="max-w-md text-[13px] text-muted-foreground">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
