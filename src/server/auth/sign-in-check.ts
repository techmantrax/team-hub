import { APIError } from "better-auth/api";
import type { Logger } from "@/server/log/logger";
import { decideAccess, isBootstrapAdmin, type OrgMembershipCheck } from "@/server/people/access";
import type { GitHubUser } from "@/server/github/app";
import type { recordSignIn } from "@/server/people/people.service";

/** Error codes shown on /sign-in?error=… */
export const SIGN_IN_ERRORS = {
  NOT_ALLOWED: "NOT_ALLOWED",
  CHECK_FAILED: "SIGN_IN_CHECK_FAILED",
} as const;

export type GitHubAccount = { accountId: string; accessToken: string | null };

export type SignInCheckDeps = {
  findGitHubAccount: (authUserId: string) => Promise<GitHubAccount | null>;
  clearAccountTokens: (authUserId: string) => Promise<void>;
  fetchGitHubUser: (accessToken: string) => Promise<GitHubUser>;
  isOrgMember: OrgMembershipCheck;
  recordSignIn: typeof recordSignIn;
  org?: string;
  bootstrapAdmins: readonly string[];
  log: Logger;
};

/**
 * Runs just before Better Auth creates a session, i.e. on every sign-in.
 * Throwing an APIError here stops the session and sends the browser to
 * /sign-in?error=<code>. Nothing about the person is logged except their GitHub login.
 */
export async function checkSignIn(authUserId: string, deps: SignInCheckDeps): Promise<void> {
  const account = await deps.findGitHubAccount(authUserId);
  if (!account?.accessToken) {
    deps.log.warn({ event: "sign_in_denied", reason: "no_github_account" }, "sign-in denied");
    throw denied(SIGN_IN_ERRORS.CHECK_FAILED, "We could not read your GitHub account. Please try again.");
  }

  let profile: GitHubUser;
  try {
    profile = await deps.fetchGitHubUser(account.accessToken);
  } catch (error) {
    deps.log.error({ event: "sign_in_denied", reason: "github_profile_failed", err: error }, "sign-in denied");
    throw denied(SIGN_IN_ERRORS.CHECK_FAILED, "GitHub did not respond. Please try again.");
  }

  if (String(profile.id) !== account.accountId) {
    deps.log.error({ event: "sign_in_denied", reason: "github_id_mismatch" }, "sign-in denied");
    throw denied(SIGN_IN_ERRORS.CHECK_FAILED, "Your GitHub account did not match. Please try again.");
  }

  const decision = await decideAccess({
    login: profile.login,
    bootstrapAdmins: deps.bootstrapAdmins,
    org: deps.org,
    isOrgMember: deps.isOrgMember,
  });

  if (!decision.allowed) {
    await deps.clearAccountTokens(authUserId).catch(() => undefined);
    if (decision.reason === "membership_check_failed") {
      deps.log.error(
        { event: "sign_in_denied", reason: decision.reason, login: profile.login, err: decision.error },
        "sign-in denied",
      );
      throw denied(SIGN_IN_ERRORS.CHECK_FAILED, "We could not confirm your GitHub org membership. Please try again.");
    }
    deps.log.warn({ event: "sign_in_denied", reason: decision.reason, login: profile.login }, "sign-in denied");
    throw denied(SIGN_IN_ERRORS.NOT_ALLOWED, "Your GitHub account is not a member of this workspace.");
  }

  await deps.recordSignIn({
    githubId: profile.id,
    login: profile.login,
    name: profile.name,
    avatarUrl: profile.avatarUrl,
    authUserId,
    isBootstrapAdmin: isBootstrapAdmin(profile.login, deps.bootstrapAdmins),
  });
  deps.log.info({ event: "sign_in_allowed", reason: decision.reason, login: profile.login }, "sign-in allowed");
}

function denied(code: string, message: string): APIError {
  return new APIError("FORBIDDEN", { code, message });
}
