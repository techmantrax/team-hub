import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/http/errors";
import { getInvitationModel } from "@/server/people/invitation.model";
import {
  acceptInvitation,
  findLiveInvitation,
  inviteMember,
  isRemovedFromWorkspace,
  listPendingInvitations,
  removeMember,
  revokeInvitation,
} from "@/server/people/invitations.service";
import { syncPeopleFromGitHub } from "@/server/people/people-sync";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { FakeGitHub, httpError } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let admin: Person;
let member: Person;
let gh: FakeGitHub;
const BOOTSTRAP = ["boss"];

beforeEach(async () => {
  await (await getPersonModel()).deleteMany({});
  await (await getInvitationModel()).deleteMany({});
  admin = await recordSignIn({
    githubId: 1,
    login: "boss",
    name: null,
    avatarUrl: null,
    authUserId: "a1",
    isBootstrapAdmin: true,
  });
  member = await recordSignIn({
    githubId: 2,
    login: "dev1",
    name: null,
    avatarUrl: null,
    authUserId: "a2",
    isBootstrapAdmin: false,
  });
  gh = new FakeGitHub();
  gh.users = [{ id: 77, login: "Asha-Rao", avatarUrl: "https://avatars.githubusercontent.com/u/77" }];
});

async function code(promise: Promise<unknown>): Promise<[number, string] | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return [error.status, error.code];
    throw error;
  }
  return undefined;
}

describe("inviteMember", () => {
  it("checks the username with GitHub and stores the account's ID and exact spelling", async () => {
    const invite = await inviteMember(admin, { login: "@asha-rao", role: "member" }, gh);
    expect(invite).toMatchObject({ login: "Asha-Rao", githubId: 77, status: "pending", role: "member", invitedByLogin: "boss" });
    expect((await listPendingInvitations(admin)).map((i) => i.login)).toEqual(["Asha-Rao"]);
  });

  it("can invite an admin", async () => {
    expect((await inviteMember(admin, { login: "asha-rao", role: "admin" }, gh)).role).toBe("admin");
  });

  it("refuses bad usernames, unknown GitHub accounts and GitHub outages", async () => {
    expect(await code(inviteMember(admin, { login: "-bad-" }, gh))).toEqual([400, "INVALID_INPUT"]);
    expect(await code(inviteMember(admin, { login: "" }, gh))).toEqual([400, "INVALID_INPUT"]);
    expect(await code(inviteMember(admin, { login: "nobody-here" }, gh))).toEqual([400, "NO_SUCH_GITHUB_USER"]);
    gh.failNext.getUser = httpError(500);
    expect(await code(inviteMember(admin, { login: "asha-rao" }, gh))).toEqual([502, "GITHUB_LOOKUP_FAILED"]);
  });

  it("refuses duplicates and people who are already members", async () => {
    await inviteMember(admin, { login: "asha-rao" }, gh);
    expect(await code(inviteMember(admin, { login: "ASHA-RAO" }, gh))).toEqual([409, "ALREADY_INVITED"]);
    expect(await code(inviteMember(admin, { login: "dev1" }, null))).toEqual([409, "ALREADY_MEMBER"]);
  });

  it("works without GitHub (username only) and is admin-only", async () => {
    expect((await inviteMember(admin, { login: "someone" }, null)).githubId).toBeNull();
    expect(await code(inviteMember(member, { login: "other" }, null))).toEqual([403, "FORBIDDEN"]);
    expect(await code(listPendingInvitations(member))).toEqual([403, "FORBIDDEN"]);
  });
});

describe("revokeInvitation", () => {
  it("revokes a pending invitation, once", async () => {
    const invite = await inviteMember(admin, { login: "asha-rao" }, gh);
    await revokeInvitation(admin, invite.id);
    expect(await listPendingInvitations(admin)).toEqual([]);
    expect(await findLiveInvitation({ githubId: 77, login: "asha-rao" })).toBeNull();
    expect(await code(revokeInvitation(admin, invite.id))).toEqual([409, "NOT_PENDING"]);
    expect(await code(revokeInvitation(admin, "6650f0f0f0f0f0f0f0f0f0f0"))).toEqual([404, "NOT_FOUND"]);
    expect(await code(revokeInvitation(member, invite.id))).toEqual([403, "FORBIDDEN"]);
  });

  it("frees the username for a new invitation", async () => {
    const invite = await inviteMember(admin, { login: "asha-rao" }, gh);
    await revokeInvitation(admin, invite.id);
    await expect(inviteMember(admin, { login: "asha-rao" }, gh)).resolves.toMatchObject({ status: "pending" });
  });
});

describe("findLiveInvitation and acceptInvitation", () => {
  it("matches by GitHub ID, so a renamed account still gets in", async () => {
    await inviteMember(admin, { login: "asha-rao" }, gh);
    expect(await findLiveInvitation({ githubId: 77, login: "asha-new-name" })).toMatchObject({ githubId: 77, status: "pending" });
    expect(await findLiveInvitation({ githubId: 99, login: "asha-rao" })).toBeNull();
  });

  it("matches a username-only invitation, and pins the ID once accepted", async () => {
    const invite = await inviteMember(admin, { login: "someone" }, null);
    expect(await findLiveInvitation({ githubId: 55, login: "Someone" })).toMatchObject({ id: invite.id });
    await acceptInvitation(invite.id, { githubId: 55, personId: "p55" });
    expect(await findLiveInvitation({ githubId: 55, login: "renamed" })).toMatchObject({ status: "accepted", githubId: 55 });
    expect(await findLiveInvitation({ githubId: 56, login: "someone" })).toBeNull();
  });
});

describe("removeMember", () => {
  it("signs them out, keeps them out, and revokes their invitation", async () => {
    const invite = await inviteMember(admin, { login: "asha-rao" }, gh);
    const asha = await recordSignIn({
      githubId: 77,
      login: "Asha-Rao",
      name: null,
      avatarUrl: null,
      authUserId: "a77",
      isBootstrapAdmin: false,
      initialRole: "member",
    });
    await acceptInvitation(invite.id, { githubId: 77, personId: asha.id });

    await removeMember(admin, asha.id, BOOTSTRAP);
    const stored = await (await getPersonModel()).findById(asha.id).lean();
    expect(stored).toMatchObject({ isActive: false });
    expect(stored?.removedAt).toBeInstanceOf(Date);
    expect(await isRemovedFromWorkspace(77)).toBe(true);
    expect(await findLiveInvitation({ githubId: 77, login: "asha-rao" })).toBeNull();
    expect(await code(removeMember(admin, asha.id, BOOTSTRAP))).toEqual([409, "ALREADY_REMOVED"]);
  });

  it("lets a removed person come back only through a new invitation", async () => {
    const asha = await recordSignIn({
      githubId: 77,
      login: "Asha-Rao",
      name: null,
      avatarUrl: null,
      authUserId: "a77",
      isBootstrapAdmin: false,
    });
    await removeMember(admin, asha.id, BOOTSTRAP);
    await inviteMember(admin, { login: "asha-rao" }, gh);
    expect(await isRemovedFromWorkspace(77)).toBe(false);
    expect(await findLiveInvitation({ githubId: 77, login: "asha-rao" })).not.toBeNull();
  });

  it("refuses removing yourself, a bootstrap admin, an unknown person, or as a member", async () => {
    expect(await code(removeMember(admin, admin.id, BOOTSTRAP))).toEqual([409, "CANNOT_REMOVE_SELF"]);
    const otherAdmin = await recordSignIn({
      githubId: 3,
      login: "second",
      name: null,
      avatarUrl: null,
      authUserId: "a3",
      isBootstrapAdmin: true,
    });
    expect(await code(removeMember(otherAdmin, admin.id, BOOTSTRAP))).toEqual([409, "BOOTSTRAP_ADMIN"]);
    expect(await code(removeMember(admin, "6650f0f0f0f0f0f0f0f0f0f0", BOOTSTRAP))).toEqual([404, "NOT_FOUND"]);
    expect(await code(removeMember(member, admin.id, BOOTSTRAP))).toEqual([403, "FORBIDDEN"]);
  });

  it("gives an invited person their invited role on first sign-in, and an existing person keeps theirs", async () => {
    const fresh = await recordSignIn({
      githubId: 88,
      login: "new-admin",
      name: null,
      avatarUrl: null,
      authUserId: "a88",
      isBootstrapAdmin: false,
      initialRole: "admin",
    });
    expect(fresh.role).toBe("admin");
    const again = await recordSignIn({
      githubId: 2,
      login: "dev1",
      name: null,
      avatarUrl: null,
      authUserId: "a2",
      isBootstrapAdmin: false,
      initialRole: "admin",
    });
    expect(again.role).toBe("member");
  });
});

describe("people sync and the invite list", () => {
  it("never deactivates invited people, who aren't org members", async () => {
    const invite = await inviteMember(admin, { login: "asha-rao" }, gh);
    const asha = await recordSignIn({
      githubId: 77,
      login: "Asha-Rao",
      name: null,
      avatarUrl: null,
      authUserId: "a77",
      isBootstrapAdmin: false,
    });
    await acceptInvitation(invite.id, { githubId: 77, personId: asha.id });
    gh.members = [{ id: 1, login: "boss", avatarUrl: null }];
    const result = await syncPeopleFromGitHub(gh, { bootstrapAdmins: BOOTSTRAP });
    const people = await (await getPersonModel()).find({}, { login: 1, isActive: 1 }).lean();
    expect(Object.fromEntries(people.map((p) => [p.login, p.isActive]))).toEqual({ boss: true, dev1: false, "Asha-Rao": true });
    expect(result.deactivated).toBe(1);
  });
});
