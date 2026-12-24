import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getAuth } from "@/server/auth/auth";
import { getActivePersonByAuthUserId, type Person } from "@/server/people/people.service";

/**
 * Data access layer for "who is asking". Every page, server action and route
 * handler that needs a user goes through here; never trust the client.
 */
export async function getCurrentPerson(): Promise<Person | null> {
  // Read the request first: this marks the caller as request-time, so the build never runs auth code.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  return getActivePersonByAuthUserId(session.user.id);
}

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
