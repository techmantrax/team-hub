import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { AppError } from "@/server/http/errors";
import { logger, type Logger } from "@/server/log/logger";
import { getPersonModel, getTeamModel, ROLES, type PersonDoc, type Role } from "@/server/people/person.model";

export type Person = {
  id: string;
  githubId: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
  role: Role;
  isActive: boolean;
  hasSignedIn: boolean;
  lastSeenAt: Date | null;
  /** An admin removed this person (D36). */
  removed: boolean;
};

type StoredPerson = PersonDoc & { _id: { toString(): string } };

function toPerson(doc: StoredPerson): Person {
  return {
    id: doc._id.toString(),
    githubId: doc.githubId,
    login: doc.login,
    name: doc.name ?? null,
    avatarUrl: doc.avatarUrl ?? null,
    role: doc.role as Role,
    isActive: doc.isActive,
    hasSignedIn: doc.hasSignedIn,
    lastSeenAt: doc.lastSeenAt ?? null,
    removed: Boolean(doc.removedAt),
  };
}

/**
 * Called once access has been granted at sign-in. Creates or refreshes the person
 * from their GitHub profile and links them to the Better Auth user.
 * Bootstrap admins are always (re)made admin; everyone else keeps their stored role.
 */
export async function recordSignIn(input: {
  githubId: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
  authUserId: string;
  isBootstrapAdmin: boolean;
  /** Role for a first sign-in, from the invitation. Existing people keep theirs. */
  initialRole?: Role;
}): Promise<Person> {
  const People = await getPersonModel();
  const now = new Date();

  // Another person record may still hold this auth user id (e.g. a GitHub account was re-linked).
  await People.updateMany(
    { authUserId: input.authUserId, githubId: { $ne: input.githubId } },
    { $unset: { authUserId: "" }, $set: { updatedBy: "system" } },
  );

  const doc = await People.findOneAndUpdate(
    { githubId: input.githubId },
    {
      $set: {
        login: input.login,
        name: input.name,
        avatarUrl: input.avatarUrl,
        authUserId: input.authUserId,
        hasSignedIn: true,
        isActive: true,
        lastSeenAt: now,
        // Only reached when access was granted, so any old removal no longer applies.
        removedAt: null,
        removedBy: null,
        updatedBy: "system",
        ...(input.isBootstrapAdmin ? { role: "admin" } : {}),
      },
      $setOnInsert: {
        githubId: input.githubId,
        createdBy: "system",
        ...(input.isBootstrapAdmin ? {} : { role: input.initialRole ?? "member" }),
      },
    },
    { upsert: true, returnDocument: "after", lean: true },
  );
  if (!doc) throw new Error("Person upsert returned nothing");
  return toPerson(doc as StoredPerson);
}

/** GitHub ID reserved for the dev bypass person; real GitHub IDs start at 1. */
export const DEV_BYPASS_GITHUB_ID = 0;

/**
 * Dev sign-in bypass only (see src/server/auth/bypass-rule.ts): one local admin.
 */
export async function ensureDevAdmin(login: string): Promise<Person> {
  const People = await getPersonModel();
  const doc = await People.findOneAndUpdate(
    { githubId: DEV_BYPASS_GITHUB_ID },
    {
      $set: { login, role: "admin", isActive: true, hasSignedIn: true, lastSeenAt: new Date(), updatedBy: "dev-bypass" },
      $setOnInsert: { githubId: DEV_BYPASS_GITHUB_ID, name: "Dev admin", createdBy: "dev-bypass" },
    },
    { upsert: true, returnDocument: "after", lean: true },
  );
  if (!doc) throw new Error("Dev admin upsert returned nothing");
  return toPerson(doc as StoredPerson);
}

export async function getActivePersonByAuthUserId(authUserId: string): Promise<Person | null> {
  const People = await getPersonModel();
  const doc = await People.findOne({ authUserId, isActive: true }).lean();
  return doc ? toPerson(doc as StoredPerson) : null;
}

export async function listPeople(actor: Person): Promise<Person[]> {
  assertActive(actor);
  const People = await getPersonModel();
  const docs = await People.find({}).sort({ isActive: -1, login: 1 }).lean();
  return docs.map((doc) => toPerson(doc as StoredPerson));
}

export type PersonWithTeams = Person & { teams: string[] };

/** Directory: everyone, active first, with their GitHub team names. */
export async function listPeopleWithTeams(actor: Person): Promise<PersonWithTeams[]> {
  const people = await listPeople(actor);
  const Teams = await getTeamModel();
  const teams = await Teams.find({}, { name: 1, memberGithubIds: 1 }).sort({ name: 1 }).lean();
  return people.map((person) => ({
    ...person,
    teams: teams.filter((t) => (t.memberGithubIds ?? []).includes(person.githubId)).map((t) => t.name),
  }));
}

const roleSchema = z.enum(ROLES);

/**
 * Admins can change anyone's role. A change that would leave no active admin is refused.
 */
export async function setRole(
  actor: Person,
  targetId: string,
  rawRole: unknown,
  log: Logger = logger,
): Promise<Person> {
  assertActive(actor);
  if (actor.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Only admins can change roles.");
  }
  const parsedRole = roleSchema.safeParse(rawRole);
  if (!parsedRole.success) {
    throw new AppError(400, "INVALID_ROLE", "Role must be admin or member.", "role");
  }
  if (!isValidObjectId(targetId)) {
    throw new AppError(404, "NOT_FOUND", "Person not found.");
  }

  const People = await getPersonModel();
  const target = await People.findById(targetId).lean();
  if (!target) {
    throw new AppError(404, "NOT_FOUND", "Person not found.");
  }
  const role = parsedRole.data;
  if (target.role === role) {
    return toPerson(target as StoredPerson);
  }

  const updated = await People.findByIdAndUpdate(
    targetId,
    { $set: { role, updatedBy: actor.id } },
    { returnDocument: "after", lean: true },
  );
  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Person not found.");
  }

  if (role === "member") {
    // Checked after the write so two admins demoting each other at once cannot both succeed.
    const admins = await People.countDocuments({ role: "admin", isActive: true });
    if (admins === 0) {
      await People.updateOne({ _id: targetId }, { $set: { role: "admin", updatedBy: actor.id } });
      throw new AppError(409, "LAST_ADMIN", "There must be at least one admin.");
    }
  }

  log.info(
    { event: "role_changed", actor_id: actor.id, target_id: targetId, from: target.role, to: role },
    "role changed",
  );
  return toPerson(updated as StoredPerson);
}

function assertActive(actor: Person): void {
  if (!actor.isActive) {
    throw new AppError(403, "FORBIDDEN", "Your account is not active.");
  }
}
