import { CircleAlert } from "lucide-react";

/** A server action's result next to its submit button. Errors are announced to screen readers. */
export function FormMessage({ error, success }: { error?: string; success?: string }) {
  if (error) {
    return (
      <p role="alert" className="flex items-center gap-1.5 text-[13px] text-destructive">
        <CircleAlert className="size-3.5 shrink-0" aria-hidden />
        {error}
      </p>
    );
  }
  if (success) return <p className="text-[13px] text-muted-foreground">{success}</p>;
  return null;
}
