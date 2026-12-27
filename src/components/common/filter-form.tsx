"use client";

import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";

/**
 * A GET filter form that leaves empty fields out of the URL, so shared links stay short
 * ("?type=bug", not "?q=&type=bug&assignee="). Without JavaScript it still works as a plain form.
 */
export function FilterForm({ action, className, children }: { action: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim() !== "") search.set(key, value.trim());
    }
    const qs = search.toString();
    router.push(qs ? `${action}?${qs}` : action);
  }
  return (
    <form action={action} onSubmit={onSubmit} className={className}>
      {children}
    </form>
  );
}
