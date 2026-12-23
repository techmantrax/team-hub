import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/server/http/errors";
import { getPersonModel } from "@/server/people/person.model";
import {
  ensureDevAdmin,
  getActivePersonByAuthUserId,
  listPeople,
  recordSignIn,
  setRole,
  type Person,
} from "@/server/people/people.service";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

beforeEach(async () => {
  const People = await getPersonModel();
  await People.deleteMany({});
});

let nextId = 1;
function signIn(login: string, isBootstrapAdmin = false): Promise<Person> {
  const githubId = nextId++;
  return recordSignIn({
    githubId,
    login,
    name: null,
    avatarUrl: null,
    authUserId: `auth-${login}`,
    isBootstrapAdmin,
  });
}

async function codeOf(promise: Promise<unknown>): Promise<[number, string] | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return [error.status, error.code];
    throw error;
  }
  return undefined;
}

describe("recordSignIn", () => {
  it("creates a new person as member and links the auth user", async () => {
    const person = await signIn("dev1");
    expect(person).toMatchObject({ login: "dev1", role: "member", hasSignedIn: true, isActive: true });
    expect(await getActivePersonByAuthUserId("auth-dev1")).toMatchObject({ id: person.id });
  });

  it("makes a bootstrap admin an admin", async () => {
    expect((await signIn("boss", true)).role).toBe("admin");
  });

  it("keeps a role an admin gave on the next sign-in", async () => {
    const boss = await signIn("boss", true);
    const dev = await signIn("dev1");
    await setRole(boss, dev.id, "admin");

    const again = await recordSignIn({
      githubId: dev.githubId,
      login: "dev1",
      name: "Dev One",
      avatarUrl: null,
      authUserId: "auth-dev1",
      isBootstrapAdmin: false,
    });
    expect(again.role).toBe("admin");
    expect(again.name).toBe("Dev One");
  });
});

describe("setRole", () => {
  it("lets an admin promote a member", async () => {
    const boss = await signIn("boss", true);
    const dev = await signIn("dev1");
    expect((await setRole(boss, dev.id, "admin")).role).toBe("admin");
  });

  it("refuses a member (403)", async () => {
    await signIn("boss", true);
    const dev = await signIn("dev1");
    const other = await signIn("dev2");
    expect(await codeOf(setRole(dev, other.id, "admin"))).toEqual([403, "FORBIDDEN"]);
  });

  it("refuses an unknown role (400)", async () => {
    const boss = await signIn("boss", true);
    const dev = await signIn("dev1");
    expect(await codeOf(setRole(boss, dev.id, "owner"))).toEqual([400, "INVALID_ROLE"]);
  });

  it("answers 404 for a missing or malformed id", async () => {
    const boss = await signIn("boss", true);
    expect(await codeOf(setRole(boss, "not-an-id", "admin"))).toEqual([404, "NOT_FOUND"]);
    expect(await codeOf(setRole(boss, "6650f0f0f0f0f0f0f0f0f0f0", "admin"))).toEqual([404, "NOT_FOUND"]);
  });

  it("never leaves the workspace without an admin (409)", async () => {
    const boss = await signIn("boss", true);
    expect(await codeOf(setRole(boss, boss.id, "member"))).toEqual([409, "LAST_ADMIN"]);
    const People = await getPersonModel();
    expect((await People.findById(boss.id).lean())?.role).toBe("admin");
  });

  it("allows demoting an admin when another admin remains", async () => {
    const boss = await signIn("boss", true);
    const second = await signIn("second", true);
    expect((await setRole(boss, second.id, "member")).role).toBe("member");
  });

  it("refuses an inactive admin", async () => {
    const boss = await signIn("boss", true);
    const dev = await signIn("dev1");
    expect(await codeOf(setRole({ ...boss, isActive: false }, dev.id, "admin"))).toEqual([403, "FORBIDDEN"]);
  });
});

describe("listPeople", () => {
  it("lists everyone for an active person", async () => {
    const boss = await signIn("boss", true);
    await signIn("dev1");
    expect((await listPeople(boss)).map((p) => p.login)).toEqual(["boss", "dev1"]);
  });
});

describe("ensureDevAdmin", () => {
  it("creates one admin and reuses it", async () => {
    const first = await ensureDevAdmin("dev-admin");
    const second = await ensureDevAdmin("dev-admin");
    expect(first).toMatchObject({ role: "admin", githubId: 0, login: "dev-admin" });
    expect(second.id).toBe(first.id);
  });
});
