# Decisions

Short records of choices that shape the code. Newest at the bottom.

## D1. One GitHub App for sign-in and sync
The app's OAuth credentials sign people in. The app's installation token checks org membership and, from M3, syncs issues. Issues created from Team Hub show as created by the app. A GitHub App gets webhooks and higher rate limits than a personal OAuth app.

## D2. Board columns are GitHub labels
`status: todo`, `status: in-progress` and `status: review`. Done means the issue is closed. An open issue with no status label shows in To do. Labels work on every repo with no GitHub Projects setup.

## D3. Next.js on Vercel, MongoDB Atlas
- **Next.js 16** (App Router, Cache Components) runs both the UI and the API.
- **MongoDB Atlas** is the database. Local development uses Docker set up as a one-node replica set, so transactions behave as they do on Atlas.
- **Mongoose** for our models. Better Auth uses the same `MongoClient`, so there is one connection pool.
- No GCP for this project.

## D4. Better Auth instead of Auth.js
Auth.js v5 is still in beta, and the Auth.js project is now maintained under Better Auth. Better Auth is stable, ships a MongoDB adapter and a GitHub provider, and has database hooks that let us refuse a session.

## D5. Who can sign in is checked when the session is created
A Better Auth `session.create.before` hook runs on every sign-in. It:
1. Reads the person's GitHub profile with the OAuth token from this sign-in.
2. Checks that the profile ID matches the linked GitHub account.
3. Allows the person if they are in `BOOTSTRAP_ADMIN_LOGINS`, or if they are a member of `GITHUB_ORG` (checked through the app installation).
4. Otherwise throws. The session is not created, the stored token is wiped, and the browser goes to `/sign-in?error=…`.

If GitHub can't be reached, sign-in is refused (fail closed). Profile fields are never trusted from the client. The login is read fresh from GitHub on each sign-in.

## D6. Two roles: Admin and Member
Admins can change roles. Bootstrap admins are re-made admin on every sign-in. A change that would leave no active admin is refused (`409 LAST_ADMIN`). The check runs after the write and undoes it, so two admins demoting each other at the same moment can't both succeed. Admin pages answer 404 to members.

## D7. Background jobs on Inngest
Vercel has no always-on worker. The webhook route checks the signature, stores the delivery (the unique delivery ID drops duplicates; a redelivery is run again only if the first run never finished), hands it to Inngest and returns 202.

Inngest runs these jobs:
- **`github-webhook`:** 5 retries.
- **`repo-import`:** one run at a time per repo. Each page of 100 issues or comments is its own retried step. Imports are full, or cover changes since a date.
- **`nightly-catch-up`:** at 02:00 IST it re-reads what changed since each repo's last good sync, minus an hour of overlap.

Every write of GitHub data goes through one function per type (`applyIssue`, `applyComment`). Newest `updated_at` wins, so replays, retries and out-of-order deliveries are harmless.

With no Inngest variables, jobs run inline. This is for local work only, and it is logged as an error on Vercel production.

## D8. Documents: private files, versions are never changed
- **Storage:** files live in a **private** Vercel Blob store, or in `.data/uploads` for local work. There is no public URL. Every download goes through `GET /api/docs/versions/{id}`, which checks the person.
- **Upload in two steps:**
  1. The browser sends the file straight to storage. Vercel Blob gets a short-lived token, issued only for one path inside one project after the person is checked.
  2. A server action records the version. It re-reads size and type from storage, never from the browser.
- **Allowed files:** PDF, Office, OpenDocument, text, Markdown, CSV, PNG/JPEG/GIF/WebP and zip, up to 50 MB. HTML and SVG are refused because they can run script.
- **Preview:** only PDF, images and plain text open inline. Everything else downloads, with `nosniff` set.
- **Versions:** each re-upload is the next version number, taken from an atomic counter so two uploads at once never collide. Versions are never edited. They are the timeline.
- **Permissions:** members can upload and rename. Only admins can move a document to the trash or restore it. Files are kept, so a restore is complete.

## D9. A repo belongs to at most one project
This means an issue never shows on two boards. Linking a repo that is already in another project returns `409 REPO_ALREADY_LINKED`. Unlink it first. Linking also creates the three status labels. If that fails, the repo stays linked, and the failure shows on the Sync page and in the sync log.

## D10. People sync never touches roles
New org members are added as Members who haven't signed in yet. People who leave the org are marked inactive and kept, so their history still shows. Bootstrap admins and the dev bypass person are never deactivated. A login rename is followed through the GitHub ID.

## D11. Writes go to GitHub first
Creating, editing, moving, assigning and commenting all call GitHub first. GitHub's answer is then written to our copy through the same `applyIssue` used by import and webhooks. If GitHub refuses, nothing is saved here, the user sees `502 GITHUB_WRITE_FAILED`, and the failure goes to the sync log.

Moving a card only adds or removes `status:` labels, so other labels on the issue are never touched. Done means closed, and moving a card out of Done reopens it.

GitHub shows the app as the author of issues and comments written here, so the body ends with "Written in Team Hub by <name>". That line is plain text, not an @mention, so nobody gets pinged.

## D12. The board shows open issues plus the last 14 days of Done
Older closed issues stay in the database. They're found from GitHub or with search.

## D13. Wiki: one editor at a time, every save is a version
- **Edit lock:** a page has one edit lock. It's taken when someone opens the editor and renewed every minute while it stays open. It's released on Save, on Cancel, or when the tab closes (`sendBeacon`). It expires on its own after 5 minutes without a renewal.
- **Lock tokens:** each editor session gets its own lock token, so a late release from an older session can't drop a newer one. Admins can clear a lock someone left behind.
- **Saving:** a save needs the lock and the version the editor started from. A compare-and-set on `currentVersion` means a stale save is refused (`409`), never merged.
- **History:** restoring an old version adds a new version, so history is never rewritten.
- **Content check:** pages are Tiptap JSON. The server re-parses each one with the editor's own schema, caps it at 512 KB, and allows only http(s)/mailto links.
- **Sending content:** the editor sends the page as a JSON string. ProseMirror's attribute objects have no prototype, and server actions can't carry those as data.
- **Delete and restore:** a page with sub-pages can't be deleted. Deleted pages go to an admin-only trash. A page restored after its parent is gone comes back at the top level.

---

Decisions from the 24 Dec 2026 spec review. They update the ones above where they say so.

## D14. Workspace access by invite list, not GitHub org membership
`jkarthikeya56` is a personal GitHub account, so there is no org to check. Sign-in will allow people on a workspace invite list kept by Admins (Phase 2). People sync becomes a profile refresh for invited people. The rule stays one function (`src/server/people/access.ts`), so moving to an org later changes only that function. Replaces the org check in D5 and the org sync in D10 once Phase 2 lands.

## D15. Keep Better Auth
The spec named Auth.js; Better Auth stays (see D4: Auth.js v5 is still beta, Better Auth already works here with the MongoDB adapter).

## D16. Writes to GitHub stay direct, with a conflict log to come
Issue changes still go to GitHub first and are saved here only when GitHub accepts (D11), so nothing is shown as synced before it is. We don't add a "pending" queue. Odd cases (several status labels on one issue, a write GitHub refused) will be recorded in a `sync_conflicts` log and shown on the Synchronization page. On the board, a card moves the moment it is dropped and goes back, with the reason, if GitHub refuses.

## D17. Folder layout: keep `src/server/<area>`
The spec suggested `modules/`, `lib/` and `jobs/`. Business logic stays in `src/server/<area>` (same idea, already in place); UI building blocks are in `src/components/{ui,common,layout,issues}`, server actions in `src/actions`, pure shared helpers in `src/lib`.

## D18. Readable project URLs, settings under /settings
Projects keep their slug in the URL (`/projects/website`). The sync screen moved from `/admin/sync` to `/settings/synchronization` (old URL redirects); `/sign-in` becomes `/login` with Phase 2. The nightly catch-up stays an Inngest schedule rather than Vercel Cron, so retries and run history live in one place.

## D19. UI stack: shadcn/ui on Radix, Lucide, next-themes, Geist
Design tokens are CSS variables in `globals.css` for light and dark; components use semantic classes only. The palette is the spec's (primary `#2563EB` / `#60A5FA`). See `docs/design/design-system.md`. Dialog overlays are a plain dim (shadcn's backdrop blur removed).

## D20. Breadcrumbs from a parallel route, one slot page per section
The `@breadcrumbs` slot renders breadcrumbs on the server with real names, through the same services and access checks as the pages, and has its own Suspense boundary so client navigations stay instant. It has one page per section (`overview`, `people`, `projects/[...rest]`, `settings/[...rest]`). A catch-all at the root of the group would also match `/sign-in` and break it.

## D21. Models wait for their indexes on first use
`modelGetter` awaits `Model.init()` once per connection before the first query, and logs `db_index_build_failed` if an index can't be built (for example because duplicates already exist). Found when a local database had three copies of the dev admin and no unique index on `githubId`. Indexes are not rebuilt if a database is dropped while a server runs: restart after wiping a local database.

## D22. Product name in one place
The product is "Mantra's Workspace" (`src/lib/brand.ts`). It is used in the UI, in Better Auth's app name, in the status label descriptions and in the "Written in … by" line added to issues and comments on GitHub. The repo stays `team-hub`.

## D23. Drag-and-drop board with dnd-kit
Cards drag between columns with `@dnd-kit/core` (mouse after 5px, touch after a short press). Each card also has a "Move to" menu, the keyboard and screen-reader way to do the same. No drop animation: the card is already in its new column. Order inside a column is newest change first; it isn't saved because GitHub issues have no order.

## D24. Demo GitHub until the real app is connected
With `DEMO_MODE=true` (development only, refused on Vercel production) and no GitHub App variables, `getGitHubConnection()` returns a demo gateway instead of "not connected". It keeps its own copy of four sample repos' issues and comments in `demo_github`, separate from the app's data, so link, import, move, edit, assign, comment and create all run through the normal services. The header shows "Demo data" and Settings → Integrations says so. "Load demo workspace" builds two projects (repos, issues, people, wiki pages, a document) through the same services and records what it made; "Remove" deletes exactly that. This is the "clearly identified UI development" exception to the no-mock-data rule; the real app always takes over once configured.

## D25. The project frame is a layout
`/projects/[slug]/layout.tsx` renders the project name, description and tabs once, at one width (`max-w-6xl`) for every project screen. Switching tabs re-renders only the page below; the header DOM stays (a browser test checks this). Tabs highlight from the URL in a small client component (issue pages count as Board, document pages as Documents). Page titles inside a project are h2; the project name is the h1.

## D26. Repos are picked when a project is created
The New project form lists the repos the app can see that aren't in a project yet. Ticked repos are linked and imported right after the project is created. A repo that fails to link doesn't undo the project; it is logged and can be linked from the project's Overview. Creating, renaming, archiving or restoring a project revalidates the workspace layout, so the sidebar's project list updates at once.

## D27. Demo data removed
At the user's request (24 Dec, later the same day) demo mode was taken out again: the demo gateway, sample data, Load/Remove demo workspace, the "Demo data" badge and `DEMO_MODE`. D24 no longer applies. The project frame (D25) and the repo picker (D26) stay. Tests still use fakes (`tests/helpers`), which the spec allows; the app itself only shows real GitHub data.

## D28. The sign-in bypass is refused on every Vercel deployment
Before, only `VERCEL_ENV=production` refused `DEV_AUTH_BYPASS`. A preview deployment with the bypass on would have made anyone with the link an admin, so the bypass now works only when `VERCEL_ENV` is not set at all (local development).

## D29. The GitHub App works on a personal account
`GITHUB_ORG` may name an organization or a personal account. The app looks up `/orgs/{org}/installation` and, on 404, `/users/{login}/installation`. On a personal account there is no member list: people sync returns the owner only, teams are empty, and the membership check accepts only the owner (plus `BOOTSTRAP_ADMIN_LOGINS`). The invite list (D14) will let others in.

## D30. Pull requests and CI over GraphQL, read only
PRs are read with one GraphQL query per page (50), which also returns the issues each PR closes (including sidebar links) and the head commit's combined CI rollup. Import reads every open PR each run (so CI and review state stay current) and closed/merged PRs since the last sync. Webhooks (`pull_request`, `pull_request_review`, `check_suite`, `check_run`, `status`) re-read the affected PRs rather than trusting payloads, which lack CI and links. PR fields use newest-`updatedAt`-wins; the CI result is stored with the commit it belongs to and the time it was read, so neither an older read nor a result for an older commit can overwrite the current one. Only links to issues in the PR's own repo count. No writes to PRs.

## D31. One environment: `main` and one Vercel deployment
At the user's request there is no separate staging or development deployment. `main` is the only long-lived branch; Vercel builds production from it, and branch previews are switched off (they would share the production database). One GitHub App serves the deployment and local work (two callback URLs; its single webhook URL points at the deployment). `develop` is retired and CI runs on pull requests and on `main`. Supersedes the dev/prod split in the earlier setup docs. Setup steps: `docs/deployment.md`.

## D32. The repo and the GitHub App belong to `techmantrax`
At the user's request (24 Dec 2026) the repo moved from `jkarthikeya56` to the "Tech at Mantra" GitHub account `techmantrax` (tech@mantra4change.com, a personal account, not an organization), with the GitHub App transferred to it as well. `GITHUB_ORG=techmantrax`. Personal-account rules from D29 apply: until the invite list exists, only `techmantrax` and `BOOTSTRAP_ADMIN_LOGINS` can sign in. `jkarthikeya56` keeps write access as a collaborator. The live deployment is Vercel project `team-hub` (https://team-hub-pink.vercel.app).

## D33. Product name: "Mantra's Tech Workspace"
Renamed from "Mantra's Workspace" at the user's request. Still one constant (`src/lib/brand.ts`, see D22): UI, page titles, Better Auth's app name, status label descriptions and the "Written in … by" line on GitHub. Earlier decisions keep the old name as written at the time.

## D34. The GitHub App is public
A private GitHub App owned by a personal account can only be authorized by that account, so `jkarthikeya56` got a GitHub 404 signing in with `techmantrax`'s app. The app is made public. Who gets into the workspace is decided by the workspace (bootstrap admins now, the invite list later), not by GitHub; webhooks and imports only touch repos linked to a project.

## D35. CI comes from the checks and statuses APIs, not the commit
Reading a commit over GraphQL (`commits { statusCheckRollup }`) needs the app's Contents permission, so the first real import failed with "Resource not accessible by integration". CI is now read per open PR from `GET /commits/{sha}/check-runs` and `GET /commits/{sha}/status` (Checks and Commit statuses, read only) and combined: failing beats running beats passing (`combineCi`). Closed and merged PRs don't get a CI state. Import also skips pull request conversation comments, which GitHub's comment list mixes in with issue comments. Supersedes the CI part of D30.

## D36. The invite list decides who gets in
Access, in order: `BOOTSTRAP_ADMIN_LOGINS` always; nobody an admin removed; anyone with a pending or accepted invitation; members of `GITHUB_ORG` when it is an organization. Admins invite by GitHub username in **Settings → Members** (no email is sent; they share the sign-in link). When GitHub is connected the username is checked and the invitation pinned to the account's ID, so a later rename still matches and a typo is caught; without GitHub the username alone matches until the first sign-in pins the ID. The invited role applies on first sign-in. Removing a member signs them out (their person record goes inactive) and keeps them out until a new invitation; you can't remove yourself, the last admin, or a bootstrap admin. People sync never deactivates invited people. The People page is now a read-only directory; roles are managed in Members. `/sign-in` moved to `/login` (old address redirects) and a refused account lands on `/access-denied`. Better Auth rate limiting is on, stored in the database so it holds across serverless instances: 10 sign-in starts per minute per IP, 100 other auth requests. The webhook route isn't rate limited: GitHub sends bursts (a single CI run sends dozens of check events), and unsigned requests are refused before any database work.

## D37. Issue type and priority are GitHub labels
Type (`type: bug`, `type: feature`, `type: task`) and priority (`priority: urgent`, `priority: high`, `priority: medium`, `priority: low`) are labels, like board status (D2), so anyone working on GitHub sees and can change the same thing. GitHub's native issue types only exist for organizations, and `techmantrax` is a personal account (D32). Nothing extra is stored: both are read from an issue's labels each time, case-insensitively, so a label added on GitHub shows at once and no backfill was needed. With two labels of one kind, the more urgent priority and the first type (bug, feature, task) win. Setting one from the workspace re-reads the issue's labels from GitHub, removes the other labels of that kind, creates the label in the repo if it's missing (so it gets our colour) and adds it; other labels are kept. The Issues list (per project and across projects) filters by status, type, priority, assignee, repo and text, sorts by last change, creation or priority, and keeps its filters in the URL so a view can be shared. It shows the first 200 matches with the total. The Backlog is the open To do issues, grouped by priority. Sub-issues, the sync status per issue and the `sync_conflicts` list are later steps. TanStack Table (from the spec) was not needed: the list is server-rendered rows with URL filters.

## D38. Activity and notifications come from our writes and GitHub webhooks
Each project has an activity feed (issues opened, closed, reopened, moved, assigned and commented on; pull requests opened, merged, closed and review requests; wiki pages created and edited; documents uploaded), shown on the project Overview and, across active projects, on the workspace Overview. Activity is recorded when someone changes something in the workspace (with the real person as actor) and when GitHub sends a webhook (with GitHub's sender). GitHub also sends webhooks for our own writes, from the app's bot account: a bot event on a subject a person changed here in the last two minutes is that echo and is dropped, and if the echo was processed first it is replaced. Other bots (Dependabot and the like) are kept. The first import of a repo is not activity, so linking a repo doesn't flood the feed. Notifications go to active workspace members only, never to the person who acted, once per activity with the strongest reason: assigned, review requested, mentioned (`@login` in a new issue or comment, outside code), commented (on an issue you opened or are assigned to) or status changed (an issue you opened or are assigned to was closed or reopened; a pull request you opened was merged or closed). The header bell shows the unread count; opening a notification marks it read and goes to the issue, page or document (pull requests open on GitHub). Activity is kept for 180 days and notifications for 90 (TTL indexes). No email or push: in-app only for now. Recording never fails the change itself; a failure is logged as `activity_record_failed`.

## D39. Search is plain text matching for now, not Atlas Search
`/search` (and "Search everything for …" at the top of the ⌘K menu) looks through projects, issues (title and body, or `#number`), pull requests, wiki pages (title and text), documents (title and description) and people. Every word must appear; matching is case-insensitive on our synced copy; title matches rank first, then the most recently changed. Up to 8 results per kind, 50 when narrowed to one kind. Archived projects, deleted pages and documents, and inactive people are left out. Atlas Search was the spec's choice, but it needs search indexes set up in Atlas by hand and doesn't run on the local database; at this team's size plain matching is quick enough. All of it sits in `src/server/search/search.service.ts`, so Atlas Search can replace it later without changing the page. Wiki pages now keep a plain-text copy (`searchText`) on every save; pages saved before this are filled in by the first search.
