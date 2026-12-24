/** A GitHub label: its own colour as a small dot, the name in normal text so it reads in both themes. */
export function IssueLabel({ name, color }: { name: string; color: string }) {
  const hex = /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : "var(--muted-foreground)";
  return (
    <span className="inline-flex h-5 max-w-full items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium text-muted-foreground">
      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: hex }} />
      <span className="truncate">{name}</span>
    </span>
  );
}
