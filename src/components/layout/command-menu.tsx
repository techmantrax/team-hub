"use client";

import { FilePlus2, Monitor, Moon, Search, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { PROJECT_TABS, SETTINGS_NAV, WORKSPACE_NAV } from "@/components/layout/nav-config";
import { ProjectMark } from "@/components/layout/project-mark";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import type { ShellProject, ShellUser } from "@/server/workspace/shell";

/**
 * "Go to" menu (⌘K / Ctrl K): jump to any screen or project, switch theme, or search
 * everything: the last entry always offers the full search page for what was typed, so Enter
 * still picks the best screen match and falls back to search when nothing else matches.
 */
export function CommandMenu({ user, projects }: { user: ShellUser; projects: ShellProject[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { setTheme } = useTheme();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };
  const settings = SETTINGS_NAV.filter((item) => !item.adminOnly || user.role === "admin");

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="w-9 justify-center px-0 text-muted-foreground sm:w-56 sm:justify-start sm:px-2.5"
        aria-label="Go to"
      >
        <Search />
        <span className="hidden sm:inline">Go to…</span>
        <Kbd className="ml-auto hidden sm:inline-flex">⌘K</Kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Go to" description="Jump to a screen or project">
        <Command>
          <CommandInput placeholder="Go to a screen or project, or search…" value={query} onValueChange={setQuery} />
          <CommandList>
            {query.trim() ? null : <CommandEmpty>Nothing matches.</CommandEmpty>}
            <CommandGroup heading="Workspace">
              {WORKSPACE_NAV.map((item) => (
                <CommandItem key={item.href} value={`workspace ${item.title}`} onSelect={() => go(item.href)}>
                  <item.icon />
                  {item.title}
                </CommandItem>
              ))}
              {settings.map((item) => (
                <CommandItem key={item.href} value={`settings ${item.title}`} onSelect={() => go(item.href)}>
                  <span className="size-4" aria-hidden />
                  Settings · {item.title}
                </CommandItem>
              ))}
            </CommandGroup>
            {projects.length > 0 ? (
              <>
                <CommandSeparator />
                <CommandGroup heading="Projects">
                  {projects.flatMap((project) =>
                    PROJECT_TABS.map((tab) => (
                      <CommandItem
                        key={`${project.slug}${tab.path}`}
                        value={`project ${project.name} ${tab.label}`}
                        onSelect={() => go(`/projects/${project.slug}${tab.path}`)}
                      >
                        {tab.key === "overview" ? <ProjectMark name={project.name} /> : <tab.icon />}
                        {tab.key === "overview" ? project.name : `${project.name} · ${tab.label}`}
                      </CommandItem>
                    )),
                  )}
                </CommandGroup>
              </>
            ) : null}
            <CommandSeparator />
            <CommandGroup heading="Actions">
              {user.role === "admin" ? (
                <CommandItem value="action new project create" onSelect={() => go("/projects/new")}>
                  <FilePlus2 />
                  New project
                </CommandItem>
              ) : null}
              <CommandItem
                value="theme light"
                onSelect={() => {
                  setTheme("light");
                  setOpen(false);
                }}
              >
                <Sun />
                Light theme
              </CommandItem>
              <CommandItem
                value="theme dark"
                onSelect={() => {
                  setTheme("dark");
                  setOpen(false);
                }}
              >
                <Moon />
                Dark theme
              </CommandItem>
              <CommandItem
                value="theme system"
                onSelect={() => {
                  setTheme("system");
                  setOpen(false);
                }}
              >
                <Monitor />
                Use system theme
              </CommandItem>
            </CommandGroup>
            {query.trim() ? (
              <CommandGroup heading="Search" forceMount>
                <CommandItem
                  forceMount
                  value={`search-everything ${query}`}
                  onSelect={() => go(`/search?q=${encodeURIComponent(query.trim())}`)}
                >
                  <Search />
                  <span className="truncate">Search everything for &ldquo;{query.trim()}&rdquo;</span>
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
