import { getDocumentModel } from "@/server/docs/document.model";
import { AppError } from "@/server/http/errors";
import { getIssueModel } from "@/server/issues/issue.model";
import { getPersonModel } from "@/server/people/person.model";
import type { Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { getPullModel } from "@/server/pulls/pull.model";
import { wikiSearchText } from "@/server/wiki/content";
import { getWikiPageModel } from "@/server/wiki/wiki.model";

/**
 * Search across projects, issues, pull requests, wiki pages, documents and people (decision D39).
 * Plain case-insensitive matching on our synced copy: every word must appear somewhere in the
 * item. It works the same on Atlas and the local database and is quick at this team's size; if
 * it gets slow, swap this module for Atlas Search without touching the pages.
 * Archived projects, deleted pages and documents, and inactive people are left out.
 */
export const SEARCH_TYPES = ["projects", "issues", "pulls", "wiki", "documents", "people"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export type SearchHit = {
  id: string;
  type: SearchType;
  title: string;
  /** e.g. "web#12", "@login" */
  ref: string | null;
  /** A short piece of the text around the first match, if it wasn't in the title. */
  snippet: string | null;
  href: string;
  external: boolean;
  project: { slug: string; name: string } | null;
  state: string | null;
  updatedAt: Date | null;
};

export type SearchResults = {
  query: string;
  words: string[];
  groups: Record<SearchType, SearchHit[]>;
  more: Record<SearchType, boolean>;
};

const MAX_QUERY = 100;
const MAX_WORDS = 5;
const PER_GROUP = 8;
const PER_TYPE = 50;
/** Read a few more than shown, so title matches can be ranked first. */
const READ_AHEAD = 60;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function searchWords(raw: string): string[] {
  const words = raw.trim().slice(0, MAX_QUERY).split(/\s+/).filter(Boolean);
  return [...new Set(words.map((w) => w.toLowerCase()))].slice(0, MAX_WORDS);
}

/** Every word in at least one of the fields. */
function allWordsIn(words: string[], fields: string[]): Record<string, unknown> {
  return { $and: words.map((w) => ({ $or: fields.map((f) => ({ [f]: { $regex: escapeRegex(w), $options: "i" } })) })) };
}

/** Text around the first word found, about 140 characters, on one line. */
export function snippetOf(text: string, words: string[]): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  const lower = flat.toLowerCase();
  const at = words
    .map((w) => lower.indexOf(w))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  if (at === undefined) return null;
  const start = Math.max(0, at - 50);
  const end = Math.min(flat.length, at + 90);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}

function titleHasAll(title: string, words: string[]): boolean {
  const lower = title.toLowerCase();
  return words.every((w) => lower.includes(w));
}

/** Title matches first, then the most recently changed. */
function rank(hits: SearchHit[], words: string[], limit: number): { hits: SearchHit[]; more: boolean } {
  const sorted = hits
    .map((hit, index) => ({
      hit,
      index,
      title: titleHasAll(hit.title, words) || (hit.ref ? titleHasAll(hit.ref, words) : false),
    }))
    .sort(
      (a, b) =>
        Number(b.title) - Number(a.title) ||
        (b.hit.updatedAt?.getTime() ?? 0) - (a.hit.updatedAt?.getTime() ?? 0) ||
        a.index - b.index,
    )
    .map(({ hit }) => hit);
  return { hits: sorted.slice(0, limit), more: sorted.length > limit };
}

/** Wiki pages saved before search existed get their plain text filled in the first time someone searches. */
async function backfillWikiText(): Promise<void> {
  const Pages = await getWikiPageModel();
  const missing = await Pages.find({ searchText: { $exists: false } }, { content: 1 })
    .limit(200)
    .lean();
  for (const page of missing) {
    await Pages.updateOne({ _id: page._id }, { $set: { searchText: wikiSearchText(page.content) } });
  }
}

export async function search(actor: Person, rawQuery: string, only?: SearchType): Promise<SearchResults> {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
  const words = searchWords(rawQuery);
  const empty = () => Object.fromEntries(SEARCH_TYPES.map((t) => [t, []])) as unknown as Record<SearchType, SearchHit[]>;
  const groups = empty();
  const more = Object.fromEntries(SEARCH_TYPES.map((t) => [t, false])) as Record<SearchType, boolean>;
  if (words.length === 0) return { query: "", words, groups, more };

  const limit = only ? PER_TYPE : PER_GROUP;
  const wanted = (t: SearchType) => !only || only === t;

  const Projects = await getProjectModel();
  const projects = await Projects.find({ archivedAt: null }, { slug: 1, name: 1, description: 1, updatedAt: 1 }).lean();
  const projectById = new Map(projects.map((p) => [p._id.toString(), { slug: p.slug, name: p.name }]));
  const projectIds = projects.map((p) => p._id);
  const inProjects = { projectId: { $in: projectIds } };
  const asNumber = words.length === 1 ? Number(words[0].replace(/^#/, "")) : NaN;
  const byNumber = Number.isInteger(asNumber) && asNumber > 0 ? [{ number: asNumber }] : [];

  const Repos = await getRepoModel();
  const repoNames = new Map((await Repos.find(inProjects, { name: 1 }).lean()).map((r) => [r._id.toString(), r.name]));

  const tasks: Array<Promise<void>> = [];
  const put = (type: SearchType, hits: SearchHit[]) => {
    const ranked = rank(hits, words, limit);
    groups[type] = ranked.hits;
    more[type] = ranked.more;
  };

  if (wanted("projects")) {
    const hits = projects
      .filter((p) => words.every((w) => `${p.name} ${p.description ?? ""}`.toLowerCase().includes(w)))
      .map<SearchHit>((p) => ({
        id: p._id.toString(),
        type: "projects",
        title: p.name,
        ref: null,
        snippet: titleHasAll(p.name, words) ? null : snippetOf(p.description ?? "", words),
        href: `/projects/${p.slug}`,
        external: false,
        project: null,
        state: null,
        updatedAt: (p as { updatedAt?: Date }).updatedAt ?? null,
      }));
    put("projects", hits);
  }

  if (wanted("issues")) {
    tasks.push(
      (async () => {
        const Issues = await getIssueModel();
        const docs = await Issues.find({ ...inProjects, $or: [allWordsIn(words, ["title", "body"]), ...byNumber] })
          .sort({ githubUpdatedAt: -1 })
          .limit(READ_AHEAD)
          .lean();
        put(
          "issues",
          docs.flatMap((d) => {
            const project = projectById.get(d.projectId!.toString());
            if (!project) return [];
            return [
              {
                id: d._id.toString(),
                type: "issues" as const,
                title: d.title,
                ref: `${repoNames.get(d.repoId.toString()) ?? ""}#${d.number}`,
                snippet: titleHasAll(d.title, words) ? null : snippetOf(d.body ?? "", words),
                href: `/projects/${project.slug}/issues/${d._id.toString()}`,
                external: false,
                project,
                state: d.column,
                updatedAt: d.githubUpdatedAt,
              },
            ];
          }),
        );
      })(),
    );
  }

  if (wanted("pulls")) {
    tasks.push(
      (async () => {
        const Pulls = await getPullModel();
        const docs = await Pulls.find({ ...inProjects, $or: [allWordsIn(words, ["title"]), ...byNumber] })
          .sort({ githubUpdatedAt: -1 })
          .limit(READ_AHEAD)
          .lean();
        put(
          "pulls",
          docs.flatMap((d) => {
            const project = projectById.get(d.projectId!.toString());
            if (!project) return [];
            return [
              {
                id: d._id.toString(),
                type: "pulls" as const,
                title: d.title,
                ref: `${repoNames.get(d.repoId.toString()) ?? ""}#${d.number}`,
                snippet: null,
                href: d.htmlUrl,
                external: true,
                project,
                state: d.state,
                updatedAt: d.githubUpdatedAt,
              },
            ];
          }),
        );
      })(),
    );
  }

  if (wanted("wiki")) {
    tasks.push(
      (async () => {
        await backfillWikiText();
        const Pages = await getWikiPageModel();
        const docs = await Pages.find({ ...inProjects, deletedAt: null, ...allWordsIn(words, ["title", "searchText"]) })
          .sort({ lastEditedAt: -1 })
          .limit(READ_AHEAD)
          .lean();
        put(
          "wiki",
          docs.flatMap((d) => {
            const project = projectById.get(d.projectId.toString());
            if (!project) return [];
            return [
              {
                id: d._id.toString(),
                type: "wiki" as const,
                title: d.title,
                ref: null,
                snippet: titleHasAll(d.title, words) ? null : snippetOf(d.searchText ?? "", words),
                href: `/projects/${project.slug}/wiki/${d._id.toString()}`,
                external: false,
                project,
                state: null,
                updatedAt: d.lastEditedAt,
              },
            ];
          }),
        );
      })(),
    );
  }

  if (wanted("documents")) {
    tasks.push(
      (async () => {
        const Documents = await getDocumentModel();
        const docs = await Documents.find({ ...inProjects, deletedAt: null, ...allWordsIn(words, ["title", "description"]) })
          .sort({ lastUploadedAt: -1 })
          .limit(READ_AHEAD)
          .lean();
        put(
          "documents",
          docs.flatMap((d) => {
            const project = projectById.get(d.projectId.toString());
            if (!project) return [];
            return [
              {
                id: d._id.toString(),
                type: "documents" as const,
                title: d.title,
                ref: null,
                snippet: titleHasAll(d.title, words) ? null : snippetOf(d.description ?? "", words),
                href: `/projects/${project.slug}/docs/${d._id.toString()}`,
                external: false,
                project,
                state: null,
                updatedAt: d.lastUploadedAt ?? null,
              },
            ];
          }),
        );
      })(),
    );
  }

  if (wanted("people")) {
    tasks.push(
      (async () => {
        const People = await getPersonModel();
        const docs = await People.find({ isActive: true, removedAt: null, ...allWordsIn(words, ["login", "name"]) })
          .sort({ login: 1 })
          .limit(READ_AHEAD)
          .lean();
        put(
          "people",
          docs.map((d) => ({
            id: d._id.toString(),
            type: "people" as const,
            title: d.name ?? d.login,
            ref: `@${d.login}`,
            snippet: null,
            href: `/issues?assignee=${d.githubId}`,
            external: false,
            project: null,
            state: d.role,
            updatedAt: d.lastSeenAt ?? null,
          })),
        );
      })(),
    );
  }

  await Promise.all(tasks);
  return { query: words.join(" "), words, groups, more };
}
