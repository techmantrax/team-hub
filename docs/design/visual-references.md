# Visual references

What we studied before building the shell (24 Dec 2026), what we took from each, and what we
do differently. The screenshots are third-party images: they are linked here by their official
URLs and kept out of git (see `screenshots/README.md`).

Pages studied:

- Linear UI refresh: https://linear.app/changelog/2026-03-12-ui-refresh and the design write-up https://linear.app/now/behind-the-latest-design-refresh
- Linear projects: https://linear.app/changelog/2024-05-02-the-next-generation-of-linear-projects
- Linear docs: board https://linear.app/docs/board-layout, concepts https://linear.app/docs/conceptual-model, inbox https://linear.app/docs/inbox
- Notion: https://www.notion.com/help/intro-to-workspaces, https://www.notion.com/help/navigate-with-the-sidebar, https://www.notion.com/help/writing-and-editing-basics, https://www.notion.com/help/notification-settings
- GitHub Projects: https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects and https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/changing-the-layout-of-a-view (the "learning about projects" page itself has no screenshots)

## By area

| # | Area | Reference (local file) | What we learned | What we do differently |
|---|---|---|---|---|
| 1 | App shell | Linear design write-up, header system diagram (`linear-header-system.png`) | Separate layers: app frame, a location bar (where am I), a view bar (what am I looking at), content. Same header on every screen. | Breadcrumbs live in the one global header; project tabs form the view bar under the page title. No floating rounded panels. |
| 2 | Sidebar | Linear refresh, sidebar before/after (`linear-sidebar-refresh.png`); Notion sidebar (`notion-sidebar.jpg`, `notion-sidebar-sections.png`) | Dimmer sidebar so content stands out; muted text for inactive items; section labels; teams/projects listed under their own label. | Our sidebar lists projects with a one-letter mark; the open project expands into its tabs. No favourites or private sections yet. |
| 3 | Project overview | Linear project overview (`linear-project-overview.png`, image URL: https://webassets.linear.app/images/ornj730p/production/dcb1873026fbcc6081975b2e975213071f541d8b-2484x1301.png) | Title + one-line description, a properties row, tabs as pills (Overview, Issues, custom views). | Pills for our tabs (Overview, Board, Who's on what, Documents, Wiki). Repos and their sync state instead of free-form properties. |
| 4 | Issue list | Linear active issues, dark (`linear-issue-list-dark.png`, https://webassets.linear.app/images/ornj730p/production/a6643535918840dfdc1e41e4515ef1fdde3fb59d-2820x1352.png) | One line per issue: status icon, mono ID, title, metadata on the right, date. Group headers with counts. | Used for "Assigned to you" on Overview; IDs are `repo#number` because GitHub is the source. The full issue list is Phase 5. |
| 5 | Issue detail | GitHub issue pages; Linear properties panel (`linear-milestone-doc.png`) | Content left, a narrow properties column right; status shown as icon + word. | Description edits save straight to GitHub; the right column holds Status, Assignees, Labels, Repository. |
| 6 | Kanban board | GitHub Projects board (`github-projects-board.png`, https://docs.github.com/assets/cb-287583/mw-1440/images/help/projects-v2/example-board.webp); Linear board doc | Columns as tinted surfaces, counts in headers, cards with repo#number, labels, avatar. | Four fixed columns backed by `status:` labels; a status ring icon per column; drag-and-drop plus a "Move to" menu on each card. No estimates or column limits. |
| 7 | Backlog / table | GitHub Projects table (`github-projects-table.png`) | Dense table with type, status, assignee, priority columns and grouping. | Not built yet (Phase 5). Our tables use the same quiet header row and borders. |
| 8 | Documents | GitHub table layout; Notion page history | A plain table with name, version, last change, size. | Each document has a version timeline with immutable versions and change notes. |
| 9 | Wiki editor | Notion editing basics (`notion-page-editor.png`) | Breadcrumb path, large page title, quiet body, a small formatting bar. | A fixed icon toolbar above the page (no floating bubble menu yet); one editor at a time with a lock. |
| 10 | People | GitHub org people pages; Linear members | A table of avatar, name, @login, role. | Admins change roles inline; teams shown when the GitHub org has them. |
| 11 | Settings | Notion settings (`notion-settings.png`) | Left list of sections, right side: rows of label + explanation + control. | Same pattern: General, Integrations, Synchronization; members section comes with the invite list. |
| 12 | Notification centre | Linear inbox (`linear-inbox.png`) | One row per event: avatar, subject, what happened, time; read/unread. | Not built yet (Phase 8). |
| 13 | Light theme | Linear project overview; GitHub Projects | White content, very light grey sidebar, grey borders, blue only for the main action. | Our palette: `#FFFFFF` / `#F7F8FA` / `#E5E7EB`, primary `#2563EB`. |
| 14 | Dark theme | Linear issue list and borders comparison (`linear-borders-filters.png`) | Softer borders, slightly lighter content than the sidebar, muted inactive text. | Content `#111318`, sidebar `#0D0F13`, borders `#303540`, primary `#60A5FA`. |

## What we deliberately left out

- Linear's coloured gradient backdrops and glossy marketing framing: product screens only.
- Notion's emoji page icons and cover images.
- GitHub's per-label coloured pill backgrounds: our labels show their colour as a dot, so text stays readable in both themes.
