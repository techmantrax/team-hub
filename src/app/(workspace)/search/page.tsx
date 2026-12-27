import {
  BookOpen,
  CircleDot,
  ExternalLink,
  FileText,
  FolderGit2,
  GitPullRequest,
  Search,
  User,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { EmptyState, LoadingState, PageHeader, inputClass, smallButtonClass } from "@/components/common";
import { FilterForm } from "@/components/common/filter-form";
import { PageShell } from "@/components/page-shell";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireUser } from "@/server/auth/current-user";
import { SEARCH_TYPES, search, type SearchHit, type SearchType } from "@/server/search/search.service";

export const metadata: Metadata = { title: "Search" };

const TYPE_INFO: Record<SearchType, { label: string; icon: LucideIcon }> = {
  projects: { label: "Projects", icon: FolderGit2 },
  issues: { label: "Issues", icon: CircleDot },
  pulls: { label: "Pull requests", icon: GitPullRequest },
  wiki: { label: "Wiki", icon: BookOpen },
  documents: { label: "Documents", icon: FileText },
  people: { label: "People", icon: User },
};

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <PageShell>
      <PageHeader
        title="Search"
        description="Projects, issues, pull requests, wiki pages, documents and people. Every word must match."
      />
      <Suspense fallback={<LoadingState rows={6} />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Results({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const actor = await requireUser();
  const query = await searchParams;
  const q = one(query.q).slice(0, 100);
  const rawType = one(query.type);
  const only = (SEARCH_TYPES as readonly string[]).includes(rawType) ? (rawType as SearchType) : undefined;
  const results = await search(actor, q, only);
  const href = (type?: SearchType) => `/search?${new URLSearchParams({ q, ...(type ? { type } : {}) }).toString()}`;
  const shown = SEARCH_TYPES.filter((t) => results.groups[t].length > 0);

  return (
    <div className="space-y-5">
      <FilterForm action="/search" className="flex items-center gap-2">
        {only ? <input type="hidden" name="type" value={only} /> : null}
        <div className="relative w-full max-w-xl">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            name="q"
            type="search"
            defaultValue={q}
            autoFocus={!q}
            maxLength={100}
            placeholder="Search everything…"
            aria-label="Search"
            className={cn(inputClass, "h-9 pl-8")}
          />
        </div>
        <button type="submit" className={smallButtonClass}>
          Search
        </button>
      </FilterForm>

      {results.words.length > 0 ? (
        <nav aria-label="Result type" className="flex flex-wrap gap-1">
          {[undefined, ...SEARCH_TYPES].map((type) => (
            <Link
              key={type ?? "all"}
              href={href(type)}
              aria-current={type === only ? "page" : undefined}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
                type === only ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {type ? TYPE_INFO[type].label : "All"}
              {type && !only ? (
                <span className="font-normal text-muted-foreground tabular-nums">
                  {results.groups[type].length}
                  {results.more[type] ? "+" : ""}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>
      ) : null}

      {results.words.length === 0 ? (
        <EmptyState icon={Search} title="Search the workspace">
          Type a word or two, or an issue number like #42. Tip: ⌘K opens the Go to menu, which can search too.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState icon={Search} title="No matches">
          Nothing in active projects matches &ldquo;{results.query}&rdquo;. Try fewer words.
        </EmptyState>
      ) : (
        shown.map((type) => (
          <section key={type} className="space-y-2" aria-label={TYPE_INFO[type].label}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[13px] font-medium">{TYPE_INFO[type].label}</h2>
              {results.more[type] && !only ? (
                <Link href={href(type)} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                  Show more
                </Link>
              ) : null}
            </div>
            <ul className="divide-y rounded-lg border">
              {results.groups[type].map((hit) => (
                <HitRow key={hit.id} hit={hit} words={results.words} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function HitRow({ hit, words }: { hit: SearchHit; words: string[] }) {
  const Icon = TYPE_INFO[hit.type].icon;
  const title = (
    <>
      <Highlight text={hit.title} words={words} />
      {hit.external ? <ExternalLink className="ml-1 inline size-3 text-muted-foreground" aria-hidden /> : null}
    </>
  );
  return (
    <li className="flex items-start gap-3 px-4 py-2.5 text-[13px]">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {hit.external ? (
            <a href={hit.href} target="_blank" rel="noreferrer" className="font-medium hover:underline">
              {title}
            </a>
          ) : (
            <Link href={hit.href} className="font-medium hover:underline">
              {title}
            </Link>
          )}
          {hit.ref ? (
            <span className="font-mono text-xs text-muted-foreground">
              <Highlight text={hit.ref} words={words} />
            </span>
          ) : null}
          {hit.project ? <span className="text-xs text-muted-foreground">{hit.project.name}</span> : null}
        </p>
        {hit.snippet ? (
          <p className="line-clamp-2 text-xs text-muted-foreground">
            <Highlight text={hit.snippet} words={words} />
          </p>
        ) : null}
      </div>
      {hit.updatedAt ? (
        <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:inline">{formatDate(hit.updatedAt)}</span>
      ) : null}
    </li>
  );
}

/** Marks the searched words in a piece of text. Plain text only, never HTML. */
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-sm bg-primary/15 px-0.5 text-foreground">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
