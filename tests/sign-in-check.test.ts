import { isAPIError } from "better-auth/api";
import { describe, expect, it, vi } from "vitest";
import { checkSignIn, type SignInCheckDeps } from "@/server/auth/sign-in-check";
import { logger } from "@/server/log/logger";
import type { Person } from "@/server/people/people.service";

const profile = { id: 42, login: "dev1", name: "Dev One", avatarUrl: "https://avatars.githubusercontent.com/u/42" };

function deps(overrides: Partial<SignInCheckDeps> = {}): SignInCheckDeps {
  return {
    findGitHubAccount: vi.fn(async () => ({ accountId: "42", accessToken: "gho_test" })),
    clearAccountTokens: vi.fn(async () => undefined),
    fetchGitHubUser: vi.fn(async () => profile),
    isOrgMember: vi.fn(async () => true),
    recordSignIn: vi.fn(async () => ({ id: "person-1" }) as Person),
    findInvitation: vi.fn(async () => null),
    acceptInvitation: vi.fn(async () => undefined),
    isRemoved: vi.fn(async () => false),
    org: "acme",
    bootstrapAdmins: ["boss"],
    log: logger,
    ...overrides,
  };
}

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    if (isAPIError(error)) return error.body?.code;
    throw error;
  }
  return undefined;
}

describe("checkSignIn", () => {
  it("records an org member and lets them in", async () => {
    const d = deps();
    await expect(checkSignIn("user-1", d)).resolves.toBeUndefined();
    expect(d.recordSignIn).toHaveBeenCalledWith({
      githubId: 42,
      login: "dev1",
      name: "Dev One",
      avatarUrl: profile.avatarUrl,
      authUserId: "user-1",
      isBootstrapAdmin: false,
    });
  });

  it("marks a bootstrap admin as admin without asking GitHub about the org", async () => {
    const d = deps({ fetchGitHubUser: vi.fn(async () => ({ ...profile, login: "Boss" })) });
    await checkSignIn("user-1", d);
    expect(d.isOrgMember).not.toHaveBeenCalled();
    expect(d.recordSignIn).toHaveBeenCalledWith(expect.objectContaining({ isBootstrapAdmin: true }));
  });

  it("lets in someone on the invite list without asking GitHub, with the invited role, and accepts the invite", async () => {
    const d = deps({
      isOrgMember: vi.fn(async () => false),
      findInvitation: vi.fn(async () => ({ id: "inv-1", role: "admin" as const, status: "pending" as const, githubId: 42 })),
    });
    await checkSignIn("user-1", d);
    expect(d.isOrgMember).not.toHaveBeenCalled();
    expect(d.recordSignIn).toHaveBeenCalledWith(expect.objectContaining({ githubId: 42, initialRole: "admin" }));
    expect(d.acceptInvitation).toHaveBeenCalledWith("inv-1", { githubId: 42, personId: "person-1" });
  });

  it("doesn't touch an invitation that was already accepted for this account", async () => {
    const d = deps({ findInvitation: vi.fn(async () => ({ id: "inv-1", role: "member" as const, status: "accepted" as const, githubId: 42 })) });
    await checkSignIn("user-1", d);
    expect(d.acceptInvitation).not.toHaveBeenCalled();
  });

  it("keeps out someone an admin removed, even if GitHub or an old invitation would let them in", async () => {
    const d = deps({
      isRemoved: vi.fn(async () => true),
      findInvitation: vi.fn(async () => ({ id: "inv-1", role: "member" as const, status: "accepted" as const, githubId: 42 })),
    });
    expect(await errorCode(checkSignIn("user-1", d))).toBe("NOT_ALLOWED");
    expect(d.recordSignIn).not.toHaveBeenCalled();
    expect(d.clearAccountTokens).toHaveBeenCalledWith("user-1");
  });

  it("always lets a bootstrap admin in, even one marked removed", async () => {
    const d = deps({ isRemoved: vi.fn(async () => true), fetchGitHubUser: vi.fn(async () => ({ ...profile, login: "boss" })) });
    await expect(checkSignIn("user-1", d)).resolves.toBeUndefined();
  });

  it("refuses a non-member, clears their stored GitHub token and records nothing", async () => {
    const d = deps({ isOrgMember: vi.fn(async () => false) });
    expect(await errorCode(checkSignIn("user-1", d))).toBe("NOT_ALLOWED");
    expect(d.clearAccountTokens).toHaveBeenCalledWith("user-1");
    expect(d.recordSignIn).not.toHaveBeenCalled();
  });

  it("refuses when the org membership check errors (fail closed)", async () => {
    const d = deps({
      isOrgMember: vi.fn(async () => {
        throw new Error("rate limited");
      }),
    });
    expect(await errorCode(checkSignIn("user-1", d))).toBe("SIGN_IN_CHECK_FAILED");
    expect(d.recordSignIn).not.toHaveBeenCalled();
  });

  it("refuses when GitHub's profile call fails", async () => {
    const d = deps({
      fetchGitHubUser: vi.fn(async () => {
        throw new Error("502");
      }),
    });
    expect(await errorCode(checkSignIn("user-1", d))).toBe("SIGN_IN_CHECK_FAILED");
  });

  it("refuses when the profile does not belong to the linked GitHub account", async () => {
    const d = deps({ findGitHubAccount: vi.fn(async () => ({ accountId: "999", accessToken: "gho_test" })) });
    expect(await errorCode(checkSignIn("user-1", d))).toBe("SIGN_IN_CHECK_FAILED");
    expect(d.recordSignIn).not.toHaveBeenCalled();
  });

  it("refuses when there is no GitHub account or token", async () => {
    const d = deps({ findGitHubAccount: vi.fn(async () => null) });
    expect(await errorCode(checkSignIn("user-1", d))).toBe("SIGN_IN_CHECK_FAILED");
    expect(d.fetchGitHubUser).not.toHaveBeenCalled();
  });
});
