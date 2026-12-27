# GitHub integration

How Mantra's Tech Workspace talks to GitHub: what is synced today, how, and what can be added.
Setup steps for the GitHub App are in [github-app-setup.md](github-app-setup.md).

## How it connects

One **GitHub App** installed on the account or org that owns the repos.

- Sign-in uses the app's OAuth client: it tells us who the person is.
- Sync uses the app's installation token: short-lived, scoped to the repos the app was given, with no personal access tokens. Webhooks from the app tell us when something changes.

A private GitHub App can only be installed on the account that owns it. If the repos live in an
org, the org (or one of its owners) creates the app.

## A project is not a repo

A project is our own grouping. It holds one or more repos (a repo belongs to at most one
project), plus documents and wiki pages that GitHub doesn't have. Repos are picked when the
project is created, or linked later from its Overview.

## What is synced today

| GitHub | Here | Direction | How |
|---|---|---|---|
| Org members, teams | People, teams | GitHub → here | "Sync from GitHub" on People. To be replaced by the invite list (D14) |
| Repos the app can see | Repo picker, linked repos | GitHub → here | Listed live when linking |
| Issues: title, body, state, labels, assignees, author, dates | Issues, board | Both ways | Import on link, webhooks, nightly catch-up; writes go to GitHub first |
| Issue comments | Comments on the issue page | Both ways | Same |
| Labels `status: todo`, `status: in-progress`, `status: review` | Board columns | Both ways | Created on link; Done = closed |
| Labels `type: bug/feature/task`, `priority: urgent/high/medium/low` | Issue type and priority (issue page, Issues list, Backlog, board cards) | Both ways | Created in the repo the first time they're used (D37) |
| Label renames and deletes | Labels on issues | GitHub → here | Webhooks |
| Repo renamed, transferred, deleted, removed from the app | Repo record | GitHub → here | Webhooks |

| Pull requests: title, state (open, draft, merged, closed), author, branches, review decision, issues they close | Project "Pull requests" tab, issue page, board card badge | GitHub → here | Import (all open PRs every run, closed/merged since the last sync), `pull_request` and `pull_request_review` webhooks |
| CI result of each open PR's latest commit (check runs and commit statuses combined) | Same places | GitHub → here | Import, `check_suite`, `check_run` and `status` webhooks; read from the REST checks and statuses APIs (no access to code needed) |

Pull requests are read over GitHub's GraphQL API: one query returns the PR, the issues it closes
(including ones linked in GitHub's sidebar, not only "Fixes #12") and the combined CI state. Only
issues in the PR's own repo are linked. A CI result is tied to the PR's head commit, so a late
result for an older commit never overwrites the current one.

**Import** runs when a repo is linked: every issue and comment, 100 per page, each page a
retried step (Inngest). **Webhooks** keep things current: verified, stored once per delivery,
processed in the background. The **nightly catch-up** (02:00 IST) re-reads what changed since
each repo's last good sync. The newest GitHub `updated_at` always wins, so replays are harmless.

## What can be added

Pull requests and CI status are done (above). Next, ordered by how much the team would use it.
Most need one more permission on the GitHub App (accepted by the account or org owner once) and
its webhook events.

1. **Check details:** which check failed, with a link to its log.
2. **Reviewers:** who is asked to review, and each reviewer's verdict.
3. **Milestones and due dates:** filter the board and backlog by milestone. Already in the issue payload; needs a column in our model.
4. **Sub-issues, issue types and fields:** GitHub's parent/child issues and issue types map to our planned parent/child and type. Read through the GraphQL API.
5. **Iterations (sprints):** from GitHub Projects iteration fields, for the sprints feature.
6. **Repo details:** description, topics, default branch, open issue and PR counts on the project Overview. Cheap: it comes with the repo listing.
7. **Releases and tags:** a release list per repo. Permission: Contents (read).
8. **Commits:** recent commits per repo or per PR. Read on demand rather than stored, to keep the database small.

Not planned: code browsing, Actions logs and secrets. GitHub does those better.
