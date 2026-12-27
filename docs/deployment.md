# Deployment

There is **one deployment**: Vercel production, built from `main`. Every merge into `main`
deploys. This page lists everything to set up once, in the order it depends on each other.
Variable details are in [ENVIRONMENT.md](../ENVIRONMENT.md); the GitHub App fields are in
[github-app-setup.md](github-app-setup.md).

## 0. Decide where the repos live

A private GitHub App can only be installed on the account that owns it.

- Repos under a personal account (this repo lives under `techmantrax`, "Tech at Mantra", tech@mantra4change.com): create the app on that account, or transfer it there.
- Repos under an organization: an owner of that organization creates the app there.

## 1. MongoDB Atlas

1. https://cloud.mongodb.com → create a project (e.g. "Mantra Workspace").
2. **Create a cluster.** For automatic backups choose a dedicated tier (M10 or higher), or check that the Flex tier's snapshots are enough for you; the free M0 has no backups. Provider AWS, region Mumbai (`ap-south-1`), next to the app (step 2).
3. **Database Access → Add New Database User:** username e.g. `mantra-workspace`, a generated password, role *Read and write to any database*.
4. **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`). Vercel's servers don't have fixed addresses; the password and TLS protect the database. (On a dedicated tier you can later use Vercel's Secure Compute or Atlas private endpoints instead.)
5. **Connect → Drivers:** copy the connection string and put the user's password in it. This is `MONGODB_URI`. Keep it private: paste it only into Vercel.

## 2. Vercel project

1. https://vercel.com → sign up with GitHub. A team's internal tool counts as commercial use, so use the **Pro** plan (Hobby is for personal, non-commercial projects).
2. **Add New → Project → Import** `techmantrax/team-hub`. Give Vercel access to that repo when asked.
3. Project name: e.g. `mantra-workspace`, which gives `https://mantra-workspace.vercel.app` if it's free. This address is used in steps 3 and 4.
4. Framework: Next.js (detected). Build and output settings: leave the defaults. Root directory: the repo root.
5. Function region: Mumbai (`bom1`), next to the database. Set in `vercel.json` (`regions`), so there is nothing to change in the dashboard.
6. **Settings → Git:** Production Branch = `main`.
7. Only production builds: `vercel.json` has an `ignoreCommand` that skips every build except production, so pull request branches don't get deployments that would run against the production database.
8. **Settings → General → Node.js Version:** 24.x.

The first deploy can fail or show errors until steps 4 and 5 are done. That's expected.

## 3. GitHub App

Follow [github-app-setup.md](github-app-setup.md) with the address from step 2:

- Callback URLs: `https://<project>.vercel.app/api/auth/callback/github` and `http://localhost:3000/api/auth/callback/github`.
- Webhook URL: `https://<project>.vercel.app/api/github/webhook`, with a secret you generate (`openssl rand -hex 32`).
- Permissions: Metadata (read), Issues (read and write), Pull requests (read), Checks (read), Commit statuses (read). On an organization also Members (read). Account: Email addresses (read).
- Events: Issues, Issue comment, Label, Repository, Pull request, Pull request review, Check suite, Check run, Status (on an organization also Member, Membership, Organization, Team).
- Then **Install App** on the account from step 0, on the repos to sync.

Collect: App ID, Client ID, a new client secret, and a private key (`.pem`).

## 4. Vercel storage and jobs

1. **Storage → Create → Blob**, access **Private**, connect it to the project for Production. This sets `BLOB_READ_WRITE_TOKEN`.
2. **Integrations → Inngest → Add**, connect it to this project. It creates the Inngest account if needed and sets `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`. After the next deploy, the Inngest dashboard should list the app with 4 functions.

## 5. Environment variables

**Vercel → Project → Settings → Environment Variables**, environment **Production**:

| Name | Value |
|---|---|
| `MONGODB_URI` | from step 1 |
| `MONGODB_DB` | `team_hub` |
| `BETTER_AUTH_SECRET` | a new value from `openssl rand -base64 32` (not the one on your laptop) |
| `BETTER_AUTH_URL` | `https://<project>.vercel.app` |
| `GITHUB_APP_ID` | from step 3 |
| `GITHUB_APP_CLIENT_ID` | from step 3 |
| `GITHUB_APP_CLIENT_SECRET` | from step 3 |
| `GITHUB_APP_PRIVATE_KEY` | the `.pem` contents, pasted as they are |
| `GITHUB_ORG` | the account from step 0: `techmantrax` |
| `GITHUB_WEBHOOK_SECRET` | the secret from step 3 |
| `BOOTSTRAP_ADMIN_LOGINS` | your GitHub login, e.g. `jkarthikeya56` |
| `LOG_LEVEL` | `info` |

Set by the integrations, don't add by hand: `BLOB_READ_WRITE_TOKEN`, `INNGEST_EVENT_KEY`,
`INNGEST_SIGNING_KEY`. Never set `DEV_AUTH_BYPASS` on Vercel (it is refused there anyway).

Then **Deployments → the latest → Redeploy**, so the build picks up the variables.

## 6. Check it

1. `https://<project>.vercel.app/health/ready` answers `{"status":"ok"}`. A 503 means the database can't be reached: check `MONGODB_URI` and Atlas network access.
2. Open the site and **Sign in with GitHub**. You land on Overview as an admin.
3. **Settings → Integrations:** GitHub App *Connected*, Webhooks *Secret set*, File storage *Vercel Blob*, Background jobs *Inngest*.
4. **New project**, tick a repo, create. Issues and pull requests appear on the board and the Pull requests tab within a minute.
5. Change an issue on GitHub: it updates here within seconds (webhook). **Settings → Synchronization** shows each step and any failure.
6. Delete the downloaded `.pem` from your computer once it's stored in Vercel.

## Letting the team in

**Settings → Members → Invite someone**: add each person's GitHub username, then send them the sign-in link shown there. They sign in with that GitHub account; nobody else can.

Still to come: an alert when syncs keep failing.
