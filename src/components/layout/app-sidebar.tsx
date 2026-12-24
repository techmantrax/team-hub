"use client";

import { Plus, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PROJECT_TABS, WORKSPACE_NAV, isNavActive, projectTabFor } from "@/components/layout/nav-config";
import { ProjectMark } from "@/components/layout/project-mark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { ShellProject, ShellUser } from "@/server/workspace/shell";
import { PRODUCT_MARK, PRODUCT_NAME } from "@/lib/brand";

/** The global sidebar, with the current page highlighted. */
export function AppSidebar({ user, projects }: { user: ShellUser; projects: ShellProject[] }) {
  return <SidebarBody pathname={usePathname()} user={user} projects={projects} />;
}

/**
 * Shown while the session loads. It must not read the URL: it renders outside
 * any Suspense boundary, so the navigation shows straight away with no highlight.
 */
export function AppSidebarSkeleton() {
  return <SidebarBody pathname="" user={null} projects={null} />;
}

function SidebarBody({
  pathname,
  user,
  projects,
}: {
  pathname: string;
  user: ShellUser | null;
  projects: ShellProject[] | null;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={PRODUCT_NAME} className="font-semibold">
              <Link href="/overview" onClick={closeOnMobile}>
                <span
                  aria-hidden
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-primary text-[11px] font-semibold text-primary-foreground"
                >
                  {PRODUCT_MARK}
                </span>
                <span className="truncate">{PRODUCT_NAME}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {WORKSPACE_NAV.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  tooltip={item.title}
                  isActive={item.href === "/projects" ? pathname === "/projects" : isNavActive(pathname, item.href)}
                >
                  <Link href={item.href} onClick={closeOnMobile}>
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Projects</SidebarGroupLabel>
          {user?.role === "admin" ? (
            <SidebarGroupAction asChild title="New project">
              <Link href="/projects/new" onClick={closeOnMobile}>
                <Plus />
                <span className="sr-only">New project</span>
              </Link>
            </SidebarGroupAction>
          ) : null}
          <SidebarMenu>
            {projects === null ? (
              Array.from({ length: 3 }, (_, i) => (
                <SidebarMenuItem key={i}>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              ))
            ) : projects.length === 0 ? (
              <p className="px-2 py-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">No projects yet.</p>
            ) : (
              projects.map((project) => {
                const base = `/projects/${project.slug}`;
                const activeTab = projectTabFor(pathname, project.slug);
                return (
                  <SidebarMenuItem key={project.slug}>
                    <SidebarMenuButton asChild tooltip={project.name} isActive={activeTab === "overview"}>
                      <Link href={base} onClick={closeOnMobile}>
                        <ProjectMark name={project.name} />
                        <span>{project.name}</span>
                      </Link>
                    </SidebarMenuButton>
                    {activeTab ? (
                      <SidebarMenuSub>
                        {PROJECT_TABS.filter((t) => t.key !== "overview").map((tab) => (
                          <SidebarMenuSubItem key={tab.key}>
                            <SidebarMenuSubButton asChild isActive={activeTab === tab.key}>
                              <Link href={`${base}${tab.path}`} onClick={closeOnMobile}>
                                <span>{tab.label}</span>
                              </Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    ) : null}
                  </SidebarMenuItem>
                );
              })
            )}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Settings" isActive={isNavActive(pathname, "/settings")}>
              <Link href="/settings/general" onClick={closeOnMobile}>
                <Settings />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
