/**
 * Better Auth needs an email for every account, but GitHub returns none when the
 * person's email is private and the app can't read their email list. The workspace
 * never uses email addresses, so fall back to GitHub's own no-reply address for
 * the account: unique per GitHub user, and never sent mail.
 */
export function githubAccountEmail(profile: { id: number | string; login: string; email?: string | null }): string {
  const email = profile.email?.trim();
  if (email) return email;
  return `${profile.id}+${profile.login}@users.noreply.github.com`;
}
