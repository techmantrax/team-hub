/**
 * Who may sign in, in this order:
 *  1. anyone listed in BOOTSTRAP_ADMIN_LOGINS (so the first admin can always get in);
 *  2. nobody an admin removed;
 *  3. anyone on the workspace's invite list;
 *  4. a member of GITHUB_ORG when that is an organization, checked live through the GitHub App.
 * Everything else is refused. If GitHub cannot be reached we refuse too (fail closed).
 */
export type AccessReason =
  | "bootstrap_admin"
  | "removed"
  | "invited"
  | "org_member"
  | "not_org_member"
  | "no_org_configured"
  | "membership_check_failed";

export type AccessDecision = { allowed: boolean; reason: AccessReason; error?: unknown };

export type OrgMembershipCheck = (org: string, login: string) => Promise<boolean>;

export async function decideAccess(input: {
  login: string;
  bootstrapAdmins: readonly string[];
  org?: string;
  isOrgMember: OrgMembershipCheck;
  /** An admin removed this person. */
  removed?: boolean;
  /** This person has a pending or accepted invitation. */
  invited?: boolean;
}): Promise<AccessDecision> {
  if (isBootstrapAdmin(input.login, input.bootstrapAdmins)) {
    return { allowed: true, reason: "bootstrap_admin" };
  }
  if (input.removed) return { allowed: false, reason: "removed" };
  if (input.invited) return { allowed: true, reason: "invited" };
  if (!input.org) {
    return { allowed: false, reason: "no_org_configured" };
  }
  try {
    const member = await input.isOrgMember(input.org, input.login);
    return member ? { allowed: true, reason: "org_member" } : { allowed: false, reason: "not_org_member" };
  } catch (error) {
    return { allowed: false, reason: "membership_check_failed", error };
  }
}

export function isBootstrapAdmin(login: string, bootstrapAdmins: readonly string[]): boolean {
  return bootstrapAdmins.includes(login.trim().toLowerCase());
}
