/**
 * Breadcrumbs for a workspace URL. Pure: the caller supplies lookups for names
 * (project, issue, document, wiki page), so this can be unit-tested and never
 * touches the database itself. A failed lookup falls back to a generic label;
 * breadcrumbs never throw or 404, the page itself does that.
 */

export type Crumb = { label: string; href?: string; mono?: boolean };

export type CrumbLookups = {
  project(slug: string): Promise<{ id: string; name: string } | null>;
  issue(projectId: string, issueId: string): Promise<{ number: number; title: string } | null>;
  document(projectId: string, documentId: string): Promise<string | null>;
  wikiPage(projectId: string, pageId: string): Promise<string | null>;
};

const TOP_LEVEL: Record<string, string> = {
  overview: "Overview",
  projects: "Projects",
  issues: "Issues",
  documents: "Documents",
  wiki: "Wiki",
  people: "People",
  notifications: "Notifications",
  search: "Search",
  settings: "Settings",
};

const SETTINGS: Record<string, string> = {
  general: "General",
  members: "Members",
  integrations: "Integrations",
  synchronization: "Synchronization",
};

const PROJECT_TABS: Record<string, string> = {
  board: "Board",
  backlog: "Backlog",
  issues: "Issues",
  pulls: "Pull requests",
  people: "Who's on what",
  docs: "Documents",
  wiki: "Wiki",
};

const MAX_LABEL = 60;

function clip(label: string): string {
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

export async function resolveBreadcrumbs(rawSegments: string[], lookups: CrumbLookups): Promise<Crumb[]> {
  const segments = rawSegments.map((s) => decodeURIComponent(s)).filter(Boolean);
  const crumbs: Crumb[] = [];
  const [top, ...rest] = segments;
  if (!top || !TOP_LEVEL[top]) return crumbs;

  crumbs.push({ label: TOP_LEVEL[top], href: `/${top}` });

  if (top === "settings" && rest[0]) {
    crumbs.push({ label: SETTINGS[rest[0]] ?? "Settings", href: `/settings/${rest[0]}` });
  }

  if (top === "projects" && rest[0]) {
    if (rest[0] === "new") {
      crumbs.push({ label: "New project" });
    } else {
      await projectCrumbs(rest, lookups, crumbs);
    }
  }

  // The last crumb is the current page: not a link.
  const last = crumbs.at(-1);
  if (last) delete last.href;
  return crumbs;
}

async function projectCrumbs([slug, tab, id, action]: string[], lookups: CrumbLookups, crumbs: Crumb[]) {
  const base = `/projects/${slug}`;
  const project = await safe(() => lookups.project(slug));
  crumbs.push({ label: clip(project?.name ?? slug), href: base });
  if (!tab || !PROJECT_TABS[tab]) return;

  crumbs.push({ label: PROJECT_TABS[tab], href: tab === "issues" ? `${base}/board` : `${base}/${tab}` });
  if (!id) return;

  if (tab === "issues") {
    if (id === "new") {
      crumbs.push({ label: "New issue" });
      return;
    }
    const issue = project ? await safe(() => lookups.issue(project.id, id)) : null;
    crumbs.push({ label: issue ? clip(`#${issue.number} ${issue.title}`) : "Issue", href: `${base}/issues/${id}` });
    return;
  }

  if (tab === "docs") {
    const name = project ? await safe(() => lookups.document(project.id, id)) : null;
    crumbs.push({ label: clip(name ?? "Document"), href: `${base}/docs/${id}` });
    return;
  }

  if (tab === "wiki") {
    if (id === "trash") {
      crumbs.push({ label: "Trash" });
      return;
    }
    const title = project ? await safe(() => lookups.wikiPage(project.id, id)) : null;
    crumbs.push({ label: clip(title ?? "Page"), href: `${base}/wiki/${id}` });
    if (action === "edit") crumbs.push({ label: "Edit" });
    if (action === "history") crumbs.push({ label: "History" });
  }
}
