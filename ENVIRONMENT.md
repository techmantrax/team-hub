# Environment variables

Real values are never committed. Locally they live in `.env.local` (git-ignored; copy it from `.env.example`). On Vercel they are set per environment under **Project → Settings → Environment Variables**: *Production* uses the prod GitHub App and prod database. *Preview* and *Development* use the dev ones.

| Name | Required | Purpose | Where it comes from |
|---|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string. Must point at a replica set: Atlas always is, and local Docker is set up as one. | Atlas → Database → Connect → Drivers. Local: `.env.example` |
| `MONGODB_DB` | no (default `team_hub`) | Database name used by the app | You choose. Use a different name per environment |
| `BETTER_AUTH_SECRET` | yes | Signs session cookies. At least 32 characters | `openssl rand -base64 32`. Use a different value per environment |
| `BETTER_AUTH_URL` | yes | Public base URL of the app | `http://localhost:3000` locally, the Vercel domain in prod |
| `GITHUB_APP_CLIENT_ID` | yes (unless bypassed) | GitHub App OAuth client ID (sign-in) | GitHub App page, see `docs/github-app-setup.md` |
| `GITHUB_APP_CLIENT_SECRET` | yes (unless bypassed) | GitHub App OAuth client secret (sign-in) | GitHub App page → Generate a new client secret |
| `GITHUB_APP_ID` | when `GITHUB_ORG` is set | GitHub App ID, used to act as the installation | GitHub App page |
| `GITHUB_APP_PRIVATE_KEY` | when `GITHUB_ORG` is set | GitHub App private key (PEM). In `.env.local` use `\n` for line breaks | GitHub App page → Generate a private key |
| `GITHUB_ORG` | no | Org whose members may sign in. Empty = bootstrap admins only | The org the app is installed on |
| `BOOTSTRAP_ADMIN_LOGINS` | yes, for the first sign-in | Comma-separated GitHub logins that are always allowed and always admin | You |
| `DEV_AUTH_BYPASS` | no (default off) | `true` skips GitHub sign-in and acts as one local admin. **Refused when `VERCEL_ENV=production`.** For local work until sign-in is finished | You |
| `DEV_AUTH_BYPASS_LOGIN` | no (default `dev-admin`) | Login shown for the bypass admin | You |
| `GITHUB_APP_CLIENT_ID` / `GITHUB_APP_CLIENT_SECRET` note | | Optional while `DEV_AUTH_BYPASS=true`; required for real sign-in | |
| `LOG_LEVEL` | no (default `info`) | `fatal` … `trace`, or `silent` | You |

Coming in later milestones: `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` (M3, background jobs), `GITHUB_WEBHOOK_SECRET` (M3), `BLOB_READ_WRITE_TOKEN` (M5, documents).
