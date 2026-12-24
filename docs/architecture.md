# Architecture

Mantra's Tech Workspace is one Next.js application (a modular monolith) on Vercel, with MongoDB Atlas
for data, Vercel Blob for files, Inngest for background jobs and a GitHub App for repo access.
Decisions behind each choice are in [decisions/](decisions/README.md).

```
Browser ──► Next.js on Vercel ──► MongoDB Atlas      (all app data)
              │  pages (RSC)  ├──► Vercel Blob        (document files, private)
              │  server actions├──► GitHub API        (GitHub App installation token)
              │  route handlers└──► Inngest           (imports, webhook processing, nightly catch-up)
GitHub ──webhooks──► /api/github/webhook ──► stored, then processed by Inngest
```

## Layers

| Layer | Where | Rule |
|---|---|---|
| Pages and layouts | `src/app/(workspace)/…`, `src/app/sign-in` | Compose components, call services, no business rules. Anything that reads the session sits inside `<Suspense>` (Cache Components). |
| Route handlers | `src/app/api/…`, `src/app/health/…` | Thin: parse, call a service, return the standard error format. |
| Server actions | `src/actions/` | Check the user, validate, call a service, `refresh()`. Return `{ error }` or `{ success }`. |
| Services | `src/server/<area>/*.service.ts` | All business rules and permission checks. Take the acting person as the first argument. |
| Models | `src/server/<area>/*.model.ts` | Mongoose schemas and indexes. Only services use them. |
| Integrations | `src/server/github`, `src/server/docs/storage.ts`, `src/server/jobs` | Behind small interfaces (`GitHubGateway`, `FileStorage`, `dispatch`) so tests use fakes. |
| UI | `src/components/{ui,common,layout,issues}` + feature components | No data access. Client components only where interaction needs it. |
| Shared pure code | `src/lib/` | No server or browser APIs, unit-tested. |

## Request flow (a signed-in page)

1. `src/proxy.ts` sends visitors without a session cookie to `/sign-in` (optimistic only).
2. The workspace layout renders the static shell at once; the sidebar, header actions and breadcrumbs stream in.
3. `getCurrentPerson()` (memoised per request) reads the Better Auth session, or the dev admin when the bypass is on, and loads the person from MongoDB. Inactive people are refused.
4. The page's services re-check access for each read and write. Admin-only pages answer 404 to members.

## GitHub sync

- **Inbound:** a webhook is verified (HMAC), stored once by delivery ID, handed to Inngest and answered with 202. The job applies the change through one function per type (`applyIssue`, `applyComment`). The newest GitHub `updated_at` wins, so retries and out-of-order deliveries are harmless. A nightly catch-up re-reads recent changes.
- **Outbound:** an edit, move, assignment or comment calls GitHub first. Only GitHub's answer is saved here. A refusal is shown to the person and written to the sync log.
- **Board status** is stored on GitHub as `status: todo`, `status: in-progress` and `status: review`; Done means closed.

## Data

MongoDB collections, each with `createdBy`/`updatedBy`: `people`, `teams`, `projects`, `repos`,
`issues`, `issue_comments`, `sync_events` (90-day TTL), `webhook_deliveries` (30-day TTL),
`documents`, `document_versions`, `wiki_pages`, `wiki_page_versions`, plus Better Auth's
`user`, `account`, `session`, `verification`. Unique indexes guard GitHub IDs, project slugs,
delivery IDs and version numbers; models wait for their indexes before the first query.
A full field-by-field reference (`database-schema.md`) is still to be written.

## Environments

One deployment: Vercel production, built from `main`, with one GitHub App, one Atlas database, one
Blob store and Inngest production keys. Locally: Docker MongoDB on 27018, files on disk, jobs
inline or on the Inngest dev server. Variables: `ENVIRONMENT.md`; setup: `deployment.md`. The dev
sign-in bypass is refused on every Vercel deployment.

## Testing

Vitest for services and pure code (in-memory MongoDB replica set, fake GitHub), Playwright for
the shell in a real browser. See [testing.md](testing.md).
