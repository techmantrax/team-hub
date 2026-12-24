/**
 * Dev sign-in bypass. ON only when DEV_AUTH_BYPASS=true, and NEVER on Vercel
 * production, whatever the variable says. Kept free of imports so the proxy can use it too.
 */
export function isBypassAllowed(raw: { DEV_AUTH_BYPASS?: string | boolean; VERCEL_ENV?: string }): boolean {
  const requested = raw.DEV_AUTH_BYPASS === true || raw.DEV_AUTH_BYPASS === "true";
  if (!requested) return false;
  return raw.VERCEL_ENV !== "production";
}

/**
 * Demo GitHub data (DEMO_MODE=true): sample repos and issues instead of a real
 * GitHub App. Same rule as the bypass: never on Vercel production.
 */
export function isDemoAllowed(raw: { DEMO_MODE?: string | boolean; VERCEL_ENV?: string }): boolean {
  const requested = raw.DEMO_MODE === true || raw.DEMO_MODE === "true";
  if (!requested) return false;
  return raw.VERCEL_ENV !== "production";
}
