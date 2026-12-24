import { Suspense } from "react";
import { PageHeader } from "@/components/common";
import { SettingsNav, SettingsNavSkeleton } from "@/components/layout/settings-nav";
import { PageShell } from "@/components/page-shell";
import { requireUser } from "@/server/auth/current-user";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <PageShell>
      <PageHeader title="Settings" />
      <div className="grid gap-6 md:grid-cols-[11rem_1fr] md:gap-10">
        <Suspense fallback={<SettingsNavSkeleton />}>
          <SettingsNavForUser />
        </Suspense>
        <div className="min-w-0 space-y-8">{children}</div>
      </div>
    </PageShell>
  );
}

async function SettingsNavForUser() {
  const person = await requireUser();
  return <SettingsNav isAdmin={person.role === "admin"} />;
}
