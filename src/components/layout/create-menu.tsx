"use client";

import { CircleDot, FolderPlus, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { projectSlugFrom } from "@/components/layout/nav-config";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ShellProject, ShellUser } from "@/server/workspace/shell";

/**
 * The header's "New" button. Inside a project it offers that project's actions first;
 * elsewhere it asks which project. New project is for admins only (the server checks too).
 */
export function CreateMenu({ user, projects }: { user: ShellUser; projects: ShellProject[] }) {
  const pathname = usePathname();
  const slug = projectSlugFrom(pathname);
  const current = slug ? projects.find((p) => p.slug === slug) : undefined;
  const isAdmin = user.role === "admin";
  if (!isAdmin && projects.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" aria-label="Create">
          <Plus />
          <span className="hidden sm:inline">New</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {current ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">{current.name}</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link href={`/projects/${current.slug}/issues/new`}>
                <CircleDot />
                New issue
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/projects/${current.slug}/docs`}>
                <Upload />
                Upload document
              </Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : projects.length > 0 ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <CircleDot />
              New issue in…
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-80 w-56 overflow-y-auto">
              {projects.map((project) => (
                <DropdownMenuItem key={project.slug} asChild>
                  <Link href={`/projects/${project.slug}/issues/new`} className="truncate">
                    {project.name}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        {isAdmin ? (
          <>
            {current || projects.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem asChild>
              <Link href="/projects/new">
                <FolderPlus />
                New project
              </Link>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
