import { describe, expect, it, vi } from "vitest";
import { decideAccess } from "@/server/people/access";

const admins = ["boss"];

describe("decideAccess", () => {
  it("lets a bootstrap admin in without asking GitHub, ignoring case", async () => {
    const isOrgMember = vi.fn();
    const result = await decideAccess({ login: "Boss", bootstrapAdmins: admins, org: "acme", isOrgMember });
    expect(result).toEqual({ allowed: true, reason: "bootstrap_admin" });
    expect(isOrgMember).not.toHaveBeenCalled();
  });

  it("lets an org member in", async () => {
    const result = await decideAccess({
      login: "dev1",
      bootstrapAdmins: admins,
      org: "acme",
      isOrgMember: async () => true,
    });
    expect(result).toEqual({ allowed: true, reason: "org_member" });
  });

  it("refuses someone outside the org", async () => {
    const result = await decideAccess({
      login: "stranger",
      bootstrapAdmins: admins,
      org: "acme",
      isOrgMember: async () => false,
    });
    expect(result).toEqual({ allowed: false, reason: "not_org_member" });
  });

  it("refuses everyone but bootstrap admins when no org is configured", async () => {
    const isOrgMember = vi.fn();
    const result = await decideAccess({ login: "dev1", bootstrapAdmins: admins, isOrgMember });
    expect(result).toEqual({ allowed: false, reason: "no_org_configured" });
    expect(isOrgMember).not.toHaveBeenCalled();
  });

  it("fails closed when GitHub cannot answer", async () => {
    const result = await decideAccess({
      login: "dev1",
      bootstrapAdmins: admins,
      org: "acme",
      isOrgMember: async () => {
        throw new Error("GitHub down");
      },
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("membership_check_failed");
  });
});
