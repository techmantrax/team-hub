import { io } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "@/server/auth/auth";
import { isBypassAllowed } from "@/server/auth/bypass-rule";
import { getEnv } from "@/server/config/env";
import { logger } from "@/server/log/logger";
import { ensureDevAdmin, getActivePersonByAuthUserId, type Person } from "@/server/people/people.service";

let bypassWarned = false;

export function isAuthBypassEnabled(): boolean {
  const env = getEnv();
  const allowed = isBypassAllowed(env);
  if (env.DEV_AUTH_BYPASS && !allowed && !bypassWarned) {
    bypassWarned = true;
    logger.error({ event: "auth_bypass_refused", vercel_env: env.VERCEL_ENV }, "DEV_AUTH_BYPASS ignored in production");
  }
  if (allowed && !bypassWarned) {
    bypassWarned = true;
    logger.warn({ event: "auth_bypass_on", login: env.DEV_AUTH_BYPASS_LOGIN }, "sign-in is bypassed (dev only)");
  }
  return allowed;
}

/**
 * Data access layer for "who is asking". Every page, server action and route
 * handler that needs a user goes through here; never trust the client.
 * Memoised per request: the sidebar, header, breadcrumbs and page share one lookup.
 */
export const getCurrentPerson = cache(async function getCurrentPerson(): Promise<Person | null> {
  // Read the request first: this marks the caller as request-time, so the build never runs auth code.
  const requestHeaders = await headers();
  // Everything after this is database work (and timestamps): never part of a prerender.
  await io();
  if (isAuthBypassEnabled()) {
    return ensureDevAdmin(getEnv().DEV_AUTH_BYPASS_LOGIN);
  }
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  return getActivePersonByAuthUserId(session.user.id);
});

export async function requireUser(): Promise<Person> {
  const person = await getCurrentPerson();
  if (!person) redirect("/sign-in");
  return person;
}

/** Admin-only pages answer 404 to members, so they don't learn the page exists. */
export async function requireAdminPage(): Promise<Person> {
  const person = await requireUser();
  if (person.role !== "admin") notFound();
  return person;
}
