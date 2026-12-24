import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { CommandMenu } from "@/components/layout/command-menu";
import { CreateMenu } from "@/components/layout/create-menu";
import { ThemeMenu } from "@/components/layout/theme-menu";
import { UserMenu } from "@/components/layout/user-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { getShellData } from "@/server/workspace/shell";

/** Global header: sidebar toggle, breadcrumbs, then Go to, New, theme and account on the right. */
export function AppHeader({ breadcrumbs }: { breadcrumbs: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 md:px-4">
      <SidebarTrigger className="-ml-1" />
      <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
      <div className="min-w-0 flex-1">{breadcrumbs}</div>
      <Suspense fallback={<HeaderActionsSkeleton />}>
        <HeaderActions />
      </Suspense>
    </header>
  );
}

async function HeaderActions() {
  const { user, projects, demo } = await getShellData();
  return (
    <div className="flex items-center gap-1.5">
      {demo ? (
        <Link
          href="/settings/integrations"
          title="GitHub data is sample data until the GitHub App is connected"
          className="hidden h-7 items-center gap-1.5 rounded-md border border-dashed px-2 text-xs font-medium text-muted-foreground hover:text-foreground md:inline-flex"
        >
          <FlaskConical className="size-3.5" aria-hidden />
          Demo data
        </Link>
      ) : null}
      <CommandMenu user={user} projects={projects} />
      <CreateMenu user={user} projects={projects} />
      <ThemeMenu />
      <UserMenu user={user} />
    </div>
  );
}

function HeaderActionsSkeleton() {
  return (
    <div className="flex items-center gap-1.5" aria-hidden>
      <Skeleton className="h-7 w-9 sm:w-56" />
      <Skeleton className="h-7 w-16" />
      <Skeleton className="size-7 rounded-full" />
    </div>
  );
}
