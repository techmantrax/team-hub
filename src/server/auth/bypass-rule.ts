/**
 * Dev sign-in bypass. ON only when DEV_AUTH_BYPASS=true, and NEVER on Vercel
 * production, whatever the variable says. Kept free of imports so the proxy can use it too.
 */
export function isBypassAllowed(raw: { DEV_AUTH_BYPASS?: string | boolean; VERCEL_ENV?: string }): boolean {
  const requested = raw.DEV_AUTH_BYPASS === true || raw.DEV_AUTH_BYPASS === "true";
  if (!requested) return false;
  return raw.VERCEL_ENV !== "production";
}
