# Mantra's Tech Workspace

An internal engineering workspace (repo: `team-hub`): projects linked to GitHub repos, two-way GitHub issue sync, a board, people synced from GitHub, versioned documents and a wiki.

**Stack:** Next.js 16 · TypeScript · Tailwind 4 · shadcn/ui (Radix) · Lucide · next-themes · MongoDB (Atlas) · Mongoose · Better Auth (GitHub sign-in) · Octokit · Inngest · Vercel Blob · Tiptap · dnd-kit · Vercel hosting.

## Status

| Milestone | Scope | State |
|---|---|---|
| M1 Skeleton | GitHub sign-in limited to org members, Admin/Member roles, People page, health checks, CI | done |
| M2 People + projects | Sync org members and teams, projects, link repos, create status labels | done |
| M3 Inbound sync | Import issues, webhooks through Inngest, sync log | done |
| M4 Outbound + board | Edit issues here and write them to GitHub, board, person view, sync status screen | done |
| M5 Documents | Upload, versions, timeline (Vercel Blob) | done |
| M6 Wiki | Page tree, editor, versions, edit lock | done |
| P1 Design system + shell | Tokens, light/dark, sidebar, header, breadcrumbs, Go to (⌘K), Overview, Settings, drag-and-drop board | done |
| P1.5 Project frame | Persistent project header and tabs, repos picked at project creation (demo data removed again) | done |
| P1.6 PRs + CI | Pull requests and CI status synced from GitHub, shown on issues, cards and a project tab | done |
| P2 Workspace access | Invite list, Settings → Members, /login and Access denied, sign-in rate limiting | done |
| Later | See [docs/implementation-roadmap.md](docs/implementation-roadmap.md) | |
| Go-live | Real GitHub sign-in, Vercel prod, Atlas backups, alerts, security check | last |

## Run it locally

You need Node 24+ and Docker. For real GitHub data locally you also need the GitHub App's values (see [docs/github-app-setup.md](docs/github-app-setup.md)); without them, use the sign-in bypass below.

Start MongoDB. It runs as a one-node replica set on port 27018:

```sh
docker compose up -d
```

Create your local env file, then fill in the GitHub App values and your GitHub login:

```sh
cp .env.example .env.local
```

```sh
openssl rand -base64 32
```

Put that output in `BETTER_AUTH_SECRET`. Every variable is explained in [ENVIRONMENT.md](ENVIRONMENT.md).

Install and run:

```sh
npm install
npm run dev
```

Open http://localhost:3000 and choose **Sign in with GitHub**.

## Sign-in while the GitHub App isn't ready

Set `DEV_AUTH_BYPASS=true` in `.env.local`. Every request then acts as one local admin, and the account menu shows "Sign-in bypassed (dev)". The bypass is refused on every Vercel deployment, previews included.

## Deployment

One deployment: Vercel production, built from `main` on every merge. Accounts and settings to create: [docs/deployment.md](docs/deployment.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates route types, then runs `tsc` |
| `npm test` | Vitest. Database tests start a throwaway in-memory MongoDB replica set |
| `npm run test:e2e` | Playwright browser tests against a running dev server (see [docs/testing.md](docs/testing.md)) |
| `npm run build` | Production build |

CI runs lint, typecheck, test and build on every pull request. Browser tests run locally for now.

## Code layout

```
src/app/(workspace)/ signed-in pages; the shell is its layout, breadcrumbs its @breadcrumbs slot
src/app/api/        route handlers (kept thin)
src/actions/        server actions (validate, call src/server, refresh)
src/components/ui/  shadcn/ui primitives
src/components/common/  shared building blocks (page header, empty/loading/error, avatars, form classes)
src/components/layout/  the shell: sidebar, header, breadcrumbs, Go to, New, theme, settings nav
src/components/issues/  status icon, labels, the drag-and-drop board
src/lib/            pure helpers shared by client and server (breadcrumbs, board, brand, format)
src/server/         all business logic
  auth/             Better Auth setup, sign-in check, current-user helpers
  config/           validated environment variables
  db/               the shared MongoClient and Mongoose connection
  github/           GitHub App client and the GitHubGateway interface (faked in tests)
  health/           readiness check
  http/             one error format for every API
  log/              structured JSON logs (pino)
  people/           people, roles, who may sign in, people/team sync
  projects/         projects and linked repos
  issues/           board columns <-> GitHub status labels
  sync/             sync log, issue import, webhook receive/process
  docs/             documents, versions, file rules, storage (Vercel Blob or local disk)
  wiki/             wiki pages, versions, edit lock, content check
  jobs/             Inngest client, functions, and dispatch (inline when Inngest isn't configured)
  workspace/        data for the shell, integration status
src/proxy.ts        signed-out redirect only; real checks live in src/server/auth
tests/              Vitest
e2e/                Playwright
docs/               architecture, design system, roadmap, decisions, GitHub App setup
```

## Conventions

- **Branches:** one long-lived branch, `main`, which Vercel deploys to production. Work happens on `feature/*`, `fix/*` or `chore/*` and merges into `main` through a pull request.
- **Commits:** Conventional Commits.
- **Errors:** every API error has the shape `{ "error": { "code", "message", "field"?, "request_id" } }`. Unknown errors become a generic 500.
- **Logs:** JSON on stdout with an `event` name. Never tokens, keys, cookies or email addresses.
- **Access:** every page, server action and route handler re-checks the user on the server (`src/server/auth/current-user.ts`). Admin-only pages return 404 to members.
- **Health:** `GET /health/live` and `GET /health/ready` (pings MongoDB, 503 if it can't).
- **UI:** follow [docs/design/design-system.md](docs/design/design-system.md): semantic colour tokens only, both themes, no decorative effects.
- **Decisions:** [docs/decisions/](docs/decisions/README.md). Architecture: [docs/architecture.md](docs/architecture.md).
