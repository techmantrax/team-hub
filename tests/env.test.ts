import { afterEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCacheForTests } from "@/server/config/env";

const original = { ...process.env };

afterEach(() => {
  process.env = { ...original };
  resetEnvCacheForTests();
});

describe("getEnv", () => {
  it("parses the admin list and the private key's escaped newlines", () => {
    process.env.BOOTSTRAP_ADMIN_LOGINS = " Boss , second ,, ";
    process.env.GITHUB_APP_PRIVATE_KEY = "-----BEGIN-----\\nabc\\n-----END-----";
    process.env.GITHUB_ORG = "  ";
    resetEnvCacheForTests();
    const env = getEnv();
    expect(env.BOOTSTRAP_ADMIN_LOGINS).toEqual(["boss", "second"]);
    expect(env.GITHUB_APP_PRIVATE_KEY).toBe("-----BEGIN-----\nabc\n-----END-----");
    expect(env.GITHUB_ORG).toBeUndefined();
  });

  it("names missing variables without printing any values", () => {
    delete process.env.MONGODB_URI;
    process.env.BETTER_AUTH_SECRET = "short-secret-value";
    resetEnvCacheForTests();
    let message = "";
    try {
      getEnv();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("MONGODB_URI");
    expect(message).toContain("BETTER_AUTH_SECRET");
    expect(message).not.toContain("short-secret-value");
  });
});
