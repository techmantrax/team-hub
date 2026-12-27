# Implementation roadmap

Built one verified phase at a time. M1–M6 (sign-in skeleton, people and projects, inbound sync,
board and writes, documents, wiki) were built first; the phases below follow the 24 Dec 2026 spec.

## Phase 1: design system and app shell (done)

Built:

- design tokens for light and dark (`globals.css`), Geist and Geist Mono, shadcn/ui on Radix, Lucide;
- theme that follows the system, with a remembered choice (header menu, Go to menu, Settings);
- the shell: 240px sidebar (collapses to icons, a sheet on phones), 56px header, server-rendered breadcrumbs with real names;
- Go to menu (⌘K / Ctrl+K), New menu, account menu;
- Overview (open issues assigned to you, projects), Settings → General, Integrations, Synchronization;
- every existing screen moved into the shell and restyled;
- drag-and-drop board with a "Move to" menu;
- product renamed to Mantra's Tech Workspace;
- design docs: `design/design-system.md`, `design/visual-references.md`.

Acceptance criteria, all checked:

- [x] Every signed-in screen uses the same sidebar, header and breadcrumbs.
- [x] Light and dark both correct on every screen; no raw colours in app components.
- [x] The theme follows the system until picked; the pick survives a reload.
- [x] Works at 390px wide: sidebar as a sheet, no horizontal scrolling on main pages.
- [x] No page or hydration errors on the main pages (browser tests at desktop and phone sizes).
- [x] Sidebar lists only screens that work; admin-only items hidden from members, and the pages still check on the server.
- [x] Keyboard: ⌘K, ⌘B, focus rings visible, board cards movable without a mouse.
- [x] Lint, typecheck, unit tests, browser tests and production build pass.

Not done in Phase 1, on purpose: global Issues (done in Phase 3), Documents and Wiki pages, notifications, search
(they need their data features first).

## Phase 1.5: project frame (done)

- Demo GitHub data was added (D24) and then removed again at the user's request (D27).
- Project layout: the header and tabs stay while switching tabs, same width on every project screen (D25).
- Repos picked when creating a project; the sidebar updates at once (D26).
- `docs/github-integration.md`: what is synced and what can be added.

## Phase 2: workspace access (done)

- Invite list kept by admins (D36); Settings → Members: invite, revoke, roles, remove.
- `/login` (old `/sign-in` redirects) and an Access denied page.
- Rate limiting on sign-in (database-backed). The webhook route relies on signature checks instead (D36).

## Phase 3: issues (done)

- Issues list per project and across projects (sidebar → Issues): filters for state, status, type, priority, assignee, repo and text; sort by last change, newest or priority; filters live in the URL (D37).
- Backlog tab: open To do issues grouped by priority, with the priority editable in place.
- Type and priority as GitHub labels, editable on the issue page and when creating an issue, shown on board cards.

## Phase 4: activity and notifications (done)

- Activity feed per project (project Overview) and across projects (workspace Overview), from workspace writes and GitHub webhooks (D38).
- Notifications for assignments, mentions, comments, review requests and status changes; header bell with unread count; Notifications page with Unread/All and Mark all as read.

## Phase 5: search (done)

- `/search` across projects, issues, pull requests, wiki, documents and people; "Search everything" in the ⌘K menu (D39).

## Phase 3+: features, in the spec's order

1. **Issues, later:** parent/child (GitHub sub-issues), sync status per issue, `sync_conflicts` log.
2. **Wiki extras:** tables, images, comments, @mentions, templates, links to issues and documents, page diff.
3. **Documents:** checksum per version, global Documents page.
4. **Collaboration:** audit log, saved filters (search is done, D39; Atlas Search can replace it later).
5. **Meeting notes from Claude (decided 24 Dec):** Claude sends meeting notes and suggested tasks through a workspace connector; a meeting can cover several projects; members approve tasks, which are created as GitHub issues in the chosen repo and attached to the project. Design and open questions to confirm before building.
6. **More from GitHub:** pull requests and CI status are done (Phase 1.6); next milestones, sub-issues and types, iterations, repo details (see `github-integration.md`).
7. **Production readiness and go-live:** one Vercel deployment from `main` (D31, `deployment.md`), real GitHub sign-in, Atlas backups, alerts, security review, browser tests in CI.
