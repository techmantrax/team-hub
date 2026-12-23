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
