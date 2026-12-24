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
| `GITHUB_WEBHOOK_SECRET` | for webhooks | Shared secret that GitHub signs every webhook with. Without it `/api/github/webhook` answers 503 | You pick it (`openssl rand -hex 32`), then paste the same value into the GitHub App's webhook settings |
| `INNGEST_EVENT_KEY` | on Vercel | Lets the app send jobs to Inngest | Inngest dashboard → your app → Event keys (or the Vercel integration sets it) |
| `INNGEST_SIGNING_KEY` | on Vercel | Inngest signs its calls to `/api/inngest` with this | Inngest dashboard → Signing key (or the Vercel integration) |
| `INNGEST_DEV` | local, optional | `1` sends jobs to the local Inngest dev server (`npx inngest-cli@latest dev`). With no Inngest variables at all, jobs run inline in the request: fine locally, never in production | You |
| `BLOB_READ_WRITE_TOKEN` | on Vercel | Private Vercel Blob store for documents. Without it, files go to `.data/uploads` on this machine (local only; refused on Vercel) | Vercel → Storage → Blob → create a store and connect it to the project (sets the variable) |
| `DEV_AUTH_BYPASS` | no (default off) | `true` skips GitHub sign-in and acts as one local admin. **Refused when `VERCEL_ENV=production`.** For local work until sign-in is finished | You |
| `DEV_AUTH_BYPASS_LOGIN` | no (default `dev-admin`) | Login shown for the bypass admin | You |
| `DEMO_MODE` | no (default off) | `true` uses sample GitHub data (repos, issues, people) while the GitHub App variables are not set, and offers "Load demo workspace" in Settings → Integrations. Labelled "Demo data" in the header. Ignored once the real app is configured. **Refused when `VERCEL_ENV=production`.** | You |
| `LOG_LEVEL` | no (default `info`) | `fatal` … `trace`, or `silent` | You |

