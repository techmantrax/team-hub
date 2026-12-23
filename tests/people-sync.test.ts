import { beforeEach, describe, expect, it } from "vitest";
import { getPersonModel, getTeamModel } from "@/server/people/person.model";
import { syncPeopleFromGitHub } from "@/server/people/people-sync";
import { ensureDevAdmin, listPeopleWithTeams, recordSignIn } from "@/server/people/people.service";
import { getSyncEventModel } from "@/server/sync/sync-log";
import { FakeGitHub, httpError } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let gh: FakeGitHub;

beforeEach(async () => {
  await (await getPersonModel()).deleteMany({});
  await (await getTeamModel()).deleteMany({});
  await (await getSyncEventModel()).deleteMany({});
  gh = new FakeGitHub();
  gh.members = [
    { id: 1, login: "boss", avatarUrl: null },
    { id: 2, login: "dev1", avatarUrl: "https://avatars.githubusercontent.com/u/2" },
  ];
  gh.names.set("dev1", "Dev One");
  gh.teams = [{ id: 10, slug: "web", name: "Web", memberIds: [2] }];
});

describe("syncPeopleFromGitHub", () => {
  it("adds org members as members who have not signed in, with names and teams", async () => {
    const result = await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    expect(result).toEqual({ added: 2, updated: 0, deactivated: 0, teams: 1 });

    const boss = await recordSignIn({ githubId: 1, login: "boss", name: null, avatarUrl: null, authUserId: "a1", isBootstrapAdmin: true });
    const people = await listPeopleWithTeams(boss);
    const dev = people.find((p) => p.login === "dev1");
    expect(dev).toMatchObject({ name: "Dev One", role: "member", hasSignedIn: false, isActive: true, teams: ["Web"] });
  });

  it("never changes a role an admin gave", async () => {
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    const People = await getPersonModel();
    await People.updateOne({ githubId: 2 }, { $set: { role: "admin" } });
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    expect((await People.findOne({ githubId: 2 }).lean())?.role).toBe("admin");
  });

  it("follows a login rename by GitHub ID", async () => {
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    gh.members = [gh.members[0], { id: 2, login: "dev-one", avatarUrl: null }];
    const result = await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    expect(result.updated).toBe(1);
    const People = await getPersonModel();
    expect(await People.countDocuments({ githubId: 2 })).toBe(1);
    expect((await People.findOne({ githubId: 2 }).lean())?.login).toBe("dev-one");
  });

  it("deactivates people who left, but never bootstrap admins or the dev bypass person", async () => {
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    await recordSignIn({ githubId: 99, login: "Founder", name: null, avatarUrl: null, authUserId: "a99", isBootstrapAdmin: true });
    await ensureDevAdmin("dev-admin");
    gh.members = [gh.members[0]];
    gh.teams = [];

    const result = await syncPeopleFromGitHub(gh, { bootstrapAdmins: ["founder"] });
    expect(result.deactivated).toBe(1);

    const People = await getPersonModel();
    expect((await People.findOne({ githubId: 2 }).lean())?.isActive).toBe(false);
    expect((await People.findOne({ githubId: 99 }).lean())?.isActive).toBe(true);
    expect((await People.findOne({ githubId: 0 }).lean())?.isActive).toBe(true);
    expect(await (await getTeamModel()).countDocuments()).toBe(0);
  });

  it("reactivates someone who rejoins", async () => {
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    const everyone = gh.members;
    gh.members = [everyone[0]];
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    gh.members = everyone;
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    expect((await (await getPersonModel()).findOne({ githubId: 2 }).lean())?.isActive).toBe(true);
  });

  it("writes ok and failed runs to the sync log and re-throws failures", async () => {
    await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    gh.failNext.listOrgMembers = httpError(502, "Bad gateway");
    await expect(syncPeopleFromGitHub(gh, { bootstrapAdmins: [] })).rejects.toThrow("Bad gateway");

    const events = await (await getSyncEventModel()).find({ kind: "people" }).sort({ createdAt: 1 }).lean();
    expect(events.map((e) => e.status)).toEqual(["ok", "failed"]);
    expect(events[1].error).toBe("Bad gateway (HTTP 502)");
  });

  it("keeps going when one person's name can't be read", async () => {
    gh.failNext.getUserName = httpError(404);
    const result = await syncPeopleFromGitHub(gh, { bootstrapAdmins: [] });
    expect(result.added).toBe(2);
  });
});
