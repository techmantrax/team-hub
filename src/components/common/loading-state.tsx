import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder while a section's data loads. Rows mimic a list, so the page doesn't jump. */
export function LoadingState({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

/** Short inline version for small spots. */
export function Loading() {
  return <LoadingState rows={2} />;
}
