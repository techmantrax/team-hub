import { cn } from "@/lib/utils";

/** A project's initial in a small square: tells projects apart in the sidebar, also when it is collapsed to icons. */
export function ProjectMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-sidebar-border bg-background text-[10px] font-semibold uppercase text-muted-foreground",
        className,
      )}
    >
      {name.trim().charAt(0) || "?"}
    </span>
  );
}
