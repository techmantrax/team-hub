import type { ReactNode } from "react";

export const buttonClass =
  "inline-flex items-center rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50";
export const primaryButtonClass =
  "inline-flex items-center rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50";
export const inputClass = "w-full rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";

export function Loading() {
  return <p className="text-sm text-zinc-500">Loading…</p>;
}

export function FormMessage({ error, success }: { error?: string; success?: string }) {
  if (error) {
    return (
      <p role="alert" className="text-sm text-zinc-900">
        {error}
      </p>
    );
  }
  if (success) return <p className="text-sm text-zinc-600">{success}</p>;
  return null;
}

export function GitHubNotConnected({ missing }: { missing: string[] }) {
  return (
    <div className="rounded border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
      GitHub is not connected yet. Set {missing.map((m) => `\`${m}\``).join(", ")} to sync from GitHub (see
      docs/github-app-setup.md).
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-500">{children}</div>;
}
