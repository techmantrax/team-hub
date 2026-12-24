# GitHub App setup

Mantra's Workspace uses **one GitHub App** for two jobs:

1. **Sign-in**: people log in with GitHub through the app's OAuth credentials.
2. **Access and sync**: the app's installation syncs issues, comments, pull requests and CI status, and (on an org) checks membership.

It works on an **organization** or a **personal account** (for example `jkarthikeya56`). On a personal account there is no member list: the account owner and `BOOTSTRAP_ADMIN_LOGINS` can sign in, until the workspace invite list (Phase 2) lets more people in.

Create **two apps**: one for local development and one for production. They have different callback URLs and secrets, and keeping them apart means a dev mistake never touches real data.

> **Who can install it:** a *private* GitHub App can only be installed on the account that owns it. If the issues live in an organisation, create the app **under that organisation** (an org owner must do this), or make the app public. A public app can be installed by anyone, but sign-in still lets in only `GITHUB_ORG` members and `BOOTSTRAP_ADMIN_LOGINS`.

## 1. Create the app

GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**. For an org app: **Org settings → Developer settings → GitHub Apps**.

| Field | Dev app | Production app |
|---|---|---|
| GitHub App name | `Mantra Workspace (dev)` | `Mantra Workspace` |
| Homepage URL | `http://localhost:3000` | `https://<your-domain>` |
| Callback URL | `http://localhost:3000/api/auth/callback/github` | `https://<your-domain>/api/auth/callback/github` |
| Expire user authorization tokens | On | On |
| Request user authorization (OAuth) during installation | Off | Off |
| Enable Device Flow | Off | Off |
| Webhook → Active | On | On |
| Webhook URL | your smee.io channel URL (see below) | `https://<your-domain>/api/github/webhook` |
| Webhook secret | same value as `GITHUB_WEBHOOK_SECRET` | same value as `GITHUB_WEBHOOK_SECRET` |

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

**Where can this GitHub App be installed?** → *Only on this account*. This works only when the app owner is also the org; read the note above.

## 2. Collect the credentials

On the app's page after you create it:

| Value | Where on the page | Env variable |
|---|---|---|
| App ID | "About" section | `GITHUB_APP_ID` |
| Client ID | "About" section | `GITHUB_APP_CLIENT_ID` |
| Client secret | **Generate a new client secret** | `GITHUB_APP_CLIENT_SECRET` |
| Private key | **Generate a private key** (downloads a `.pem`) | `GITHUB_APP_PRIVATE_KEY` |

For `.env.local` the private key must fit on one line. This prints it with `\n` in place of line breaks:

```sh
awk 'NF {sub(/\r/, ""); printf "%s\\n", $0}' ~/Downloads/team-hub-dev.private-key.pem
```

In Vercel you can paste the `.pem` contents as they are, with real line breaks.

Delete the downloaded `.pem` once it's stored. Never commit it (`*.pem` is git-ignored).

## 3. Install the app

App page → **Install App** → choose the organisation or your own account → **All repositories**, or pick the repos to sync.

Then set `GITHUB_ORG` to that account's login (e.g. `acme`, or `jkarthikeya56` for a personal account). The app finds the installation either way.

## 4. First admin

Put your GitHub login in `BOOTSTRAP_ADMIN_LOGINS`. A bootstrap admin can always sign in and is always an admin. They can then make other people admins from **People**. Keep this list short.

## Testing without an org

Leave `GITHUB_ORG` empty. Only people in `BOOTSTRAP_ADMIN_LOGINS` can sign in, and no installation is needed.

## Webhooks on your laptop

GitHub can't reach `localhost`, so a free smee.io channel forwards webhooks to it:

1. Open https://smee.io and click **Start a new channel**. Put that URL in the dev app's **Webhook URL**.
2. Run the forwarder while you work:

```sh
npx smee-client --url https://smee.io/<your-channel> --target http://localhost:3000/api/github/webhook
```

Background jobs: with no Inngest variables, jobs run inline. To try the real queue locally, run the Inngest dev server and set `INNGEST_DEV=1`:

```sh
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
```
