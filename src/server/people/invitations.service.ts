import { isValidObjectId, type Types } from "mongoose";
import { z } from "zod";
import type { GitHubGateway } from "@/server/github/gateway";
import { AppError } from "@/server/http/errors";
import { logger, type Logger } from "@/server/log/logger";
import { getInvitationModel, type InvitationDoc, type InvitationStatus } from "@/server/people/invitation.model";
import type { Person } from "@/server/people/people.service";
import { getPersonModel, ROLES, type Role } from "@/server/people/person.model";

/**
 * The workspace access list. Admins invite people by GitHub username; the person signs
 * in with that GitHub account. Removing someone keeps them out even if GitHub (an org)
 * would otherwise let them in. See D36.
 */

export type Invitation = {
  id: string;
  login: string;
  githubId: number | null;
  avatarUrl: string | null;
  role: Role;
  status: InvitationStatus;
  invitedByLogin: string;
  createdAt: Date;
};

type StoredInvitation = InvitationDoc & { _id: Types.ObjectId; createdAt?: Date };

function toInvitation(doc: StoredInvitation): Invitation {
  return {
    id: doc._id.toString(),
    login: doc.login,
    githubId: doc.githubId ?? null,
    avatarUrl: doc.avatarUrl ?? null,
    role: doc.role as Role,
    status: doc.status as InvitationStatus,
    invitedByLogin: doc.invitedByLogin,
    createdAt: doc.createdAt ?? new Date(0),
  };
}

function requireAdmin(actor: Person): void {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only admins can manage members.");
}

/** GitHub's username rules: letters, digits and single hyphens, not at either end, at most 39 characters. */
const loginSchema = z
  .string()
  .trim()
  .min(1, "Enter a GitHub username.")
  .max(39, "GitHub usernames are at most 39 characters.")
  .regex(/^[a-z\d](?:[a-z\d]|-(?=[a-z\d]))*$/i, "That isn't a valid GitHub username.");

const inviteSchema = z.object({
  login: z
    .string()
    .transform((v) => v.trim().replace(/^@/, ""))
    .pipe(loginSchema),
  role: z.enum(ROLES).default("member"),
});

const LIVE: InvitationStatus[] = ["pending", "accepted"];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function listPendingInvitations(actor: Person): Promise<Invitation[]> {
  requireAdmin(actor);
  const Invitations = await getInvitationModel();
  const docs = await Invitations.find({ status: "pending" }).sort({ createdAt: -1 }).lean();
  return docs.map((d) => toInvitation(d as StoredInvitation));
}

export async function inviteMember(
  actor: Person,
  raw: unknown,
  gh: GitHubGateway | null,
  log: Logger = logger,
): Promise<Invitation> {
  requireAdmin(actor);
  const parsed = inviteSchema.safeParse(raw);
  if (!parsed.success)
    throw new AppError(400, "INVALID_INPUT", parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? "login"));
  let { login } = parsed.data;
  const { role } = parsed.data;

  // Ask GitHub, when connected: catches typos, and ties the invite to the account's permanent ID.
  let githubId: number | null = null;
  let avatarUrl: string | null = null;
  if (gh) {
    let user;
    try {
      user = await gh.getUser(login);
    } catch (error) {
      log.error({ event: "invite_lookup_failed", err: error }, "GitHub user lookup failed");
      throw new AppError(
        502,
        "GITHUB_LOOKUP_FAILED",
        "Couldn't check that username with GitHub. Try again in a moment.",
        "login",
      );
    }
    if (!user) throw new AppError(400, "NO_SUCH_GITHUB_USER", `There's no GitHub account called "${login}".`, "login");
    githubId = user.id;
    avatarUrl = user.avatarUrl;
    login = user.login;
  }

  const People = await getPersonModel();
  const person = await People.findOne(
    githubId !== null ? { githubId } : { login: new RegExp(`^${escapeRegex(login)}$`, "i") },
  ).lean();
  if (person && person.isActive && !person.removedAt) {
    throw new AppError(409, "ALREADY_MEMBER", `${person.login} is already a member.`, "login");
  }

  const Invitations = await getInvitationModel();
  try {
    const doc = await Invitations.create({
      login,
      loginLower: login.toLowerCase(),
      githubId,
      avatarUrl,
      role,
      status: "pending",
      invitedBy: actor.id,
      invitedByLogin: actor.login,
      createdBy: actor.id,
      updatedBy: actor.id,
    });
    // A person an admin removed earlier can come back through a new invite.
    if (person?.removedAt)
      await People.updateOne({ _id: person._id }, { $set: { removedAt: null, removedBy: null, updatedBy: actor.id } });
    log.info({ event: "member_invited", login, role }, "member invited");
    return toInvitation(doc.toObject() as StoredInvitation);
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      throw new AppError(409, "ALREADY_INVITED", `${login} is already invited.`, "login");
    throw error;
  }
}

export async function revokeInvitation(actor: Person, invitationId: string, log: Logger = logger): Promise<void> {
  requireAdmin(actor);
  const Invitations = await getInvitationModel();
  const doc = isValidObjectId(invitationId) ? await Invitations.findById(invitationId).lean() : null;
  if (!doc) throw new AppError(404, "NOT_FOUND", "Invitation not found.");
  if (doc.status !== "pending")
    throw new AppError(409, "NOT_PENDING", "Only pending invitations can be revoked. To take away access, remove the member.");
  await Invitations.updateOne(
    { _id: doc._id, status: "pending" },
    { $set: { status: "revoked", revokedAt: new Date(), revokedBy: actor.id, updatedBy: actor.id } },
  );
  log.info({ event: "invitation_revoked", login: doc.login }, "invitation revoked");
}

/**
 * Takes away someone's access: they are signed out (their person record goes inactive)
 * and can't sign in again until an admin invites them again.
 */
export async function removeMember(
  actor: Person,
  personId: string,
  bootstrapAdmins: readonly string[],
  log: Logger = logger,
): Promise<void> {
  requireAdmin(actor);
  const People = await getPersonModel();
  const person = isValidObjectId(personId) ? await People.findById(personId).lean() : null;
  if (!person) throw new AppError(404, "NOT_FOUND", "Person not found.");
  if (person._id.toString() === actor.id) throw new AppError(409, "CANNOT_REMOVE_SELF", "You can't remove yourself.");
  if (bootstrapAdmins.includes(person.login.toLowerCase())) {
    throw new AppError(
      409,
      "BOOTSTRAP_ADMIN",
      `${person.login} is set as a first admin (BOOTSTRAP_ADMIN_LOGINS). Remove them from that setting first.`,
    );
  }
  if (person.removedAt) throw new AppError(409, "ALREADY_REMOVED", `${person.login} was already removed.`);

  const now = new Date();
  await People.updateOne(
    { _id: person._id },
    { $set: { isActive: false, removedAt: now, removedBy: actor.id, updatedBy: actor.id } },
  );
  // Checked after the write, like setRole, so two admins removing each other can't both succeed.
  if (person.role === "admin" && (await People.countDocuments({ role: "admin", isActive: true, removedAt: null })) === 0) {
    await People.updateOne(
      { _id: person._id },
      { $set: { isActive: person.isActive, removedAt: null, removedBy: null, updatedBy: actor.id } },
    );
    throw new AppError(409, "LAST_ADMIN", "The workspace needs at least one admin.");
  }
  const Invitations = await getInvitationModel();
  await Invitations.updateMany(
    { status: { $in: LIVE }, $or: [{ githubId: person.githubId }, { loginLower: person.login.toLowerCase() }] },
    { $set: { status: "revoked", revokedAt: now, revokedBy: actor.id, updatedBy: actor.id } },
  );
  log.info({ event: "member_removed", login: person.login }, "member removed");
}

// ---------- used at sign-in ----------

export type LiveInvitation = { id: string; role: Role; status: InvitationStatus; githubId: number | null };

/** A pending or accepted invitation for this GitHub account (by ID, or by username when the ID isn't known yet). */
export async function findLiveInvitation(account: { githubId: number; login: string }): Promise<LiveInvitation | null> {
  const Invitations = await getInvitationModel();
  const doc = await Invitations.findOne({
    status: { $in: LIVE },
    $or: [{ githubId: account.githubId }, { githubId: null, loginLower: account.login.toLowerCase() }],
  }).lean();
  return doc
    ? { id: doc._id.toString(), role: doc.role as Role, status: doc.status as InvitationStatus, githubId: doc.githubId ?? null }
    : null;
}

export async function acceptInvitation(invitationId: string, account: { githubId: number; personId: string }): Promise<void> {
  const Invitations = await getInvitationModel();
  await Invitations.updateOne(
    { _id: invitationId, status: { $in: LIVE } },
    {
      $set: {
        status: "accepted",
        acceptedAt: new Date(),
        acceptedPersonId: account.personId,
        githubId: account.githubId,
        updatedBy: "system",
      },
    },
  );
}

/** True if an admin removed this GitHub account. */
export async function isRemovedFromWorkspace(githubId: number): Promise<boolean> {
  const People = await getPersonModel();
  return Boolean(await People.exists({ githubId, removedAt: { $ne: null } }));
}
