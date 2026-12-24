/**
 * Dev sign-in bypass. ON only when DEV_AUTH_BYPASS=true and the app is NOT running
 * on Vercel at all (VERCEL_ENV is set on every Vercel deployment, previews included):
 * a preview URL with the bypass on would make anyone with the link an admin.
 * Kept free of imports so the proxy can use it too.
 */
export function isBypassAllowed(raw: { DEV_AUTH_BYPASS?: string | boolean; VERCEL_ENV?: string }): boolean {
  const requested = raw.DEV_AUTH_BYPASS === true || raw.DEV_AUTH_BYPASS === "true";
  if (!requested) return false;
  return !raw.VERCEL_ENV;
}
