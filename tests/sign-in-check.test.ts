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
    recordSignIn: vi.fn(async () => ({}) as Person),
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
