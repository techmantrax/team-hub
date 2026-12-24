import { Suspense, type ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar, AppSidebarSkeleton } from "@/components/layout/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { getShellData } from "@/server/workspace/shell";

/**
 * The frame around every signed-in screen: sidebar, header with breadcrumbs, content.
 * The static parts render at once; anything that needs the session streams in.
 */
export function WorkspaceShell({ breadcrumbs, children }: { breadcrumbs: ReactNode; children: ReactNode }) {
  return (
    <SidebarProvider>
      <Suspense fallback={<AppSidebarSkeleton />}>
        <SidebarWithData />
      </Suspense>
      <SidebarInset className="min-w-0">
        <AppHeader breadcrumbs={breadcrumbs} />
        <div className="flex-1 px-4 py-6 md:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

async function SidebarWithData() {
  const { user, projects } = await getShellData();
  return <AppSidebar user={user} projects={projects} />;
}
