# Design system

How Mantra's Tech Workspace looks, and the rules that keep every screen consistent. Read this before
building or restyling a page. The tokens live in `src/app/globals.css`; components in
`src/components/ui` (shadcn/ui, Radix base) and `src/components/common`.

## Direction

An engineering workspace, not a marketing site. We borrow:

- **Linear:** a calm, slightly dimmer sidebar so content stands out; dense lists; one consistent header on every screen.
- **Notion:** the page tree and a quiet, document-first editor.
- **GitHub:** issue metadata (repo#number in mono, labels with their own colour, a details column on the right) and board columns.

We do not copy their branding, icons or layouts one to one. See `visual-references.md`.

## Rules

Never:

- gradients, glows, glass or blurred backdrops (dialog overlays are a plain dim);
- heavy shadows; cards get `shadow-xs` at most, only the dragged card gets `shadow-lg`;
- coloured stripes or `border-left` accents on cards and callouts;
- oversized dashboard numbers, vanity metrics or decorative charts;
- decorative icons, stock photos or illustrations;
- raw colours in components (`bg-zinc-100`, `#2563eb`). Use the semantic tokens below.

Always:

- subtle 1px borders (`border`), consistent 4px-based spacing;
- empty states that say why the list is empty and what to do next;
- the same page header (`PageHeader`), section header (`SectionHeader`) and table style everywhere;
- both themes checked for every change.

## Colour tokens

Semantic names, defined for light (`:root`) and dark (`.dark`). Use them as Tailwind classes:
`bg-background`, `text-muted-foreground`, `border-border`, `bg-surface`, `text-destructive`...

| Token | Light | Dark | Used for |
|---|---|---|---|
| `background` | `#FFFFFF` | `#111318` | Page and content area |
| `surface` | `#F7F8FA` | `#191C23` | Board columns, comment headers, notices |
| `foreground` | `#171717` | `#F3F4F6` | Body text |
| `muted-foreground` | `#64748B` | `#9CA3AF` | Secondary text, metadata |
| `border` / `input` | `#E5E7EB` | `#303540` | Borders, inputs |
| `primary` | `#2563EB` | `#60A5FA` | The one main action per area, focus ring, links in wiki pages |
| `accent` | `#EEF0F3` | `#252A35` | Hover and selected backgrounds |
| `muted` / `secondary` | `#F1F3F5` | `#1F232B` | Code backgrounds, avatar fallbacks |
| `card` / `popover` | `#FFFFFF` | `#191C23` | Cards, menus, dialogs |
| `sidebar` | `#F7F8FA` | `#0D0F13` | Sidebar, one step dimmer than content |
| `success` | `#16A34A` | `#4ADE80` | Done, in sync, connected |
| `warning` | `#D97706` | `#FBBF24` | In progress, importing |
| `info` | `#0284C7` | `#38BDF8` | Review |
| `destructive` | `#DC2626` | `#F87171` | Errors, failed syncs, destructive actions |

Colour is never the only signal: status icons change shape (an empty ring fills up, Done is a
check), dots always sit next to a word, errors carry an icon and text.

## Type

Geist for UI text, Geist Mono for identifiers (`web#41`, `acme/web`, `@login`, file names,
keyboard shortcuts, env variable names). Both load through `next/font` in `src/app/layout.tsx`.

| Element | Class | Size / weight |
|---|---|---|
| Page heading | `text-2xl font-semibold tracking-tight` | 24px / 600 (wiki page title: 30px) |
| Section heading | `text-base font-semibold` | 16px / 600 |
| Card heading / list title | `text-[13px] font-medium` or `text-sm font-medium` | 13–14px / 500 |
| Body | `text-sm` | 14px / 400 (the body default) |
| Secondary | `text-[13px] text-muted-foreground` | 13px / 400 |
| Metadata | `text-xs` / `text-[11px]` | 11–12px / 400–500 |
| Identifiers | `font-mono text-xs` | 12px mono |

## Layout

| Part | Size |
|---|---|
| Sidebar | 240px (`15rem`), collapses to 48px icons (⌘B / Ctrl+B); a sheet below 768px |
| Header | 56px (`h-14`), sticky |
| Page padding | 24px top, 16px sides on phones, 32px from `md` |
| Content width | `max-w-5xl` for reading pages; boards and wide tables use the full width (`PageShell wide`) |
| Radius | 6px base (`--radius: 0.375rem`); controls 5px, cards 6px |
| Gaps | sections 24–32px, components 8–16px |

## Shell

`src/components/layout/`:

- `workspace-shell.tsx`: sidebar + header + content. The static parts render at once; anything that needs the session streams in behind Suspense.
- `app-sidebar.tsx`: the product name, Overview / Projects / People, the project list (the open project expands into its tabs), Settings at the bottom. Only screens that work are listed (`nav-config.ts`).
- `app-header.tsx`: sidebar toggle, breadcrumbs, then Go to (⌘K), New, theme and account.
- `breadcrumb-slot.tsx` + the `@breadcrumbs` parallel route: real names for projects, issues, documents and wiki pages, looked up with the same access checks as the pages.
- `command-menu.tsx`: "Go to" jumps to screens and projects. It is not search; full-text search comes with Atlas Search.
- `create-menu.tsx`: New issue / Upload document in the current project, New project for admins.

## Components

| Need | Use |
|---|---|
| Buttons | `<Button>` from `ui/button`. For plain `<a>`/`<Link>`/`<button>`: `primaryButtonClass`, `buttonClass`, `smallButtonClass`, `ghostButtonClass` from `common` |
| Form fields | `inputClass`, `selectClass`, `labelClass` |
| Forms bound to server actions | `ActionForm` (pending state, message, optional confirm dialog) |
| Confirming a hard-to-undo step | `ActionForm confirm=… destructive` or `ConfirmDialog`. Never `window.confirm` |
| Page and section titles | `PageHeader`, `SectionHeader` |
| Tables | `ui/table` inside `rounded-lg border` |
| Empty, loading, error | `EmptyState`, `LoadingState` (skeleton rows), `ErrorState`, `Notice` |
| People | `UserAvatar`, `AvatarStack` |
| Issue status | `IssueStatusIcon`, `IssueStatus` |
| GitHub labels | `IssueLabel` (label colour as a dot, name in normal text) |
| Settings rows | `SettingsSection`, `SettingsRow` |

## Themes

`next-themes` with the `class` strategy. It follows the operating system until the person picks
Light, Dark or System (header menu, Go to menu, or Settings → General); the choice is kept in
localStorage. Components never branch on the theme; tokens do the work.

## Motion

Short and functional only: 150ms colour transitions, the sidebar slide, menus fading in. The
board does not animate the drop: the card is already in its new column.
