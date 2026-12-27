import {
  BookOpen,
  CircleDot,
  FileText,
  GitPullRequest,
  House,
  Inbox,
  Kanban,
  LayoutList,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * Navigation the whole app shares (sidebar, Go-to menu, project tabs).
 * Only screens that work are listed. Documents and Wiki (across projects) join this list
 * when they are built, see docs/implementation-roadmap.md. Notifications live behind the header bell.
 */
export type NavItem = { title: string; href: string; icon: LucideIcon };

export const WORKSPACE_NAV: NavItem[] = [
  { title: "Overview", href: "/overview", icon: House },
  { title: "Projects", href: "/projects", icon: LayoutList },
  { title: "Issues", href: "/issues", icon: CircleDot },
  { title: "People", href: "/people", icon: Users },
];

export type SettingsItem = { title: string; href: string; adminOnly: boolean; description: string };

export const SETTINGS_NAV: SettingsItem[] = [
  { title: "General", href: "/settings/general", adminOnly: false, description: "Appearance and your profile" },
  { title: "Members", href: "/settings/members", adminOnly: true, description: "Invite people, roles, remove access" },
  {
    title: "Integrations",
    href: "/settings/integrations",
    adminOnly: true,
    description: "GitHub, file storage and background jobs",
  },
  {
    title: "Synchronization",
    href: "/settings/synchronization",
    adminOnly: true,
    description: "Repo health, failed syncs and retries",
  },
];

export const PROJECT_TABS = [
  { key: "overview", label: "Overview", path: "", icon: LayoutList },
  { key: "issues", label: "Issues", path: "/issues", icon: CircleDot },
  { key: "board", label: "Board", path: "/board", icon: Kanban },
  { key: "backlog", label: "Backlog", path: "/backlog", icon: Inbox },
  { key: "pulls", label: "Pull requests", path: "/pulls", icon: GitPullRequest },
  { key: "people", label: "Who's on what", path: "/people", icon: Users },
  { key: "docs", label: "Documents", path: "/docs", icon: FileText },
  { key: "wiki", label: "Wiki", path: "/wiki", icon: BookOpen },
] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number]["key"];

/** Which project tab a path belongs to. Single issue pages belong to Issues. */
export function projectTabFor(pathname: string, slug: string): ProjectTab | null {
  const base = `/projects/${slug}`;
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return null;
  const next = pathname.slice(base.length).split("/")[1] ?? "";
  if (next === "") return "overview";
  const tab = PROJECT_TABS.find((t) => t.path === `/${next}`);
  return tab ? tab.key : null;
}

/** Whether a top-level nav item is the current section. */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The project slug in the current path, if any ("new" is the create form, not a project). */
export function projectSlugFrom(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)/.exec(pathname);
  if (!match || match[1] === "new") return null;
  return decodeURIComponent(match[1]);
}
