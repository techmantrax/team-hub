import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl px-6 py-8">{children}</main>
    </>
  );
}
