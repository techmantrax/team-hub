# GitHub App setup

Mantra's Tech Workspace uses **one GitHub App** for two jobs:

1. **Sign-in**: people log in with GitHub through the app's OAuth credentials.
2. **Access and sync**: the app's installation syncs issues, comments, pull requests and CI status, and (on an org) checks membership.

It works on an **organization** or a **personal account** (for example `techmantrax`, the "Tech at Mantra" account). On a personal account there is no member list: the account owner and `BOOTSTRAP_ADMIN_LOGINS` can sign in, until the workspace invite list (Phase 2) lets more people in.

Create **one app**. It serves the single deployment (Vercel production) and your laptop: a GitHub App can have several callback URLs, so both sign-ins work. Its one webhook URL points at the deployment. Note that local work with the app's values talks to the same real repos.

> **Who can install it:** a *private* GitHub App can only be installed on the account that owns it. If the issues live in an organisation, create the app **under that organisation** (an org owner must do this), or make the app public. A public app can be installed by anyone, but sign-in still lets in only `GITHUB_ORG` members and `BOOTSTRAP_ADMIN_LOGINS`.

## 1. Create the app

GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**. For an org app: **Org settings → Developer settings → GitHub Apps**.

| Field | Value |
|---|---|
| GitHub App name | `Tech Mantra Workspace` (must be unique on GitHub; the live one is `tech-mantra-workspace`) |
| Homepage URL | `https://<your-project>.vercel.app` |
| Callback URL 1 | `https://<your-project>.vercel.app/api/auth/callback/github` |
| Callback URL 2 (click **Add Callback URL**) | `http://localhost:3000/api/auth/callback/github` |
| Expire user authorization tokens | On |
| Request user authorization (OAuth) during installation | Off |
| Enable Device Flow | Off |
| Webhook → Active | On |
| Webhook URL | `https://<your-project>.vercel.app/api/github/webhook` |
| Webhook secret | the same value as `GITHUB_WEBHOOK_SECRET` (`openssl rand -hex 32`) |

### Permissions

| Group | Permission | Access | Why |
|---|---|---|---|
| Repository | Metadata | Read-only | Required by GitHub |
| Repository | Issues | Read and write | Issue sync, board moves, comments |
| Repository | Pull requests | Read-only | Pull request sync |
| Repository | Checks | Read-only | CI status on pull requests |
| Repository | Commit statuses | Read-only | CI status from older CI tools that report statuses |
| Organization | Members | Read-only | Org only: sign-in check and team sync. Not shown for personal accounts |
| Account | Email addresses | Read-only | Sign-in needs the person's email |

### Subscribe to events

Tick **Issues**, **Issue comment**, **Label**, **Repository**, **Pull request**, **Pull request review**, **Check suite**, **Check run** and **Status**. On an org app also tick **Member**, **Membership**, **Organization** and **Team**. The app always receives installation events, so there's nothing to tick for those.

> **Adding permissions later:** if the app already exists, add the new permissions and events on its settings page. GitHub then asks the account or org owner to **accept the new permissions** on the installation (Settings → Applications → Installed GitHub Apps). Until they accept, PR and CI sync answer "Resource not accessible by integration".

**Where can this GitHub App be installed?** → **Any account** (a public app). On a personal account (like `techmantrax`) a *private* app can only be used by that account itself: everyone else gets a GitHub 404 when they try to sign in. Making it public lets your team sign in with their own GitHub accounts; the workspace still decides who gets in (`BOOTSTRAP_ADMIN_LOGINS`, and later the invite list), and it ignores repos that aren't linked to a project, so someone installing the app elsewhere sees nothing here. If the app already exists: app settings → **Advanced** → **Make public**.

## 2. Collect the credentials

On the app's page after you create it:

| Value | Where on the page | Env variable |
|---|---|---|
| App ID | "About" section | `GITHUB_APP_ID` |
| Client ID | "About" section | `GITHUB_APP_CLIENT_ID` |
| Client secret | **Generate a new client secret** | `GITHUB_APP_CLIENT_SECRET` |
| Private key | **Generate a private key** (downloads a `.pem`) | `GITHUB_APP_PRIVATE_KEY` |

In Vercel paste the `.pem` contents as they are, with real line breaks. For `.env.local` the key must fit on one line; this prints it with `\n` in place of line breaks:

```sh
awk 'NF {sub(/\r/, ""); printf "%s\\n", $0}' ~/Downloads/mantra-workspace.private-key.pem
```


Delete the downloaded `.pem` once it's stored. Never commit it (`*.pem` is git-ignored).

## 3. Install the app

App page → **Install App** → choose the organisation or your own account → **All repositories**, or pick the repos to sync.

Then set `GITHUB_ORG` to that account's login (e.g. `acme`, or `techmantrax` for a personal account). The app finds the installation either way.

## 4. First admin

Put your GitHub login in `BOOTSTRAP_ADMIN_LOGINS`. A bootstrap admin can always sign in and is always an admin. They can then make other people admins from **People**. Keep this list short.

## Testing without an org

Leave `GITHUB_ORG` empty. Only people in `BOOTSTRAP_ADMIN_LOGINS` can sign in, and no installation is needed.

## Webhooks on your laptop

The app's one webhook URL points at the deployment, so your laptop doesn't receive webhooks. Use
**Sync** on a project's Overview (or Settings → Synchronization) to pull changes locally. To try
webhooks locally for a while, point the app's Webhook URL at a smee.io channel and run
`npx smee-client --url https://smee.io/<channel> --target http://localhost:3000/api/github/webhook`;
point it back at the deployment afterwards.

Background jobs: with no Inngest variables, jobs run inline. To try the real queue locally, run the Inngest dev server and set `INNGEST_DEV=1`:

```sh
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
```
