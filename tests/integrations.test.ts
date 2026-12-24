import { afterEach, describe, expect, it } from "vitest";
import { resetEnvCacheForTests } from "@/server/config/env";
import { AppError } from "@/server/http/errors";
import type { Person } from "@/server/people/people.service";
import { getIntegrationStatus } from "@/server/workspace/integrations";

const original = { ...process.env };

afterEach(() => {
  process.env = { ...original };
  resetEnvCacheForTests();
});

function person(role: "admin" | "member", isActive = true): Person {
  return {
    id: "p1",
    githubId: 1,
    login: "boss",
    name: null,
    avatarUrl: null,
    role,
    isActive,
    hasSignedIn: true,
    lastSeenAt: null,
  };
}

function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetEnvCacheForTests();
}

describe("getIntegrationStatus", () => {
  it("reports what is configured without returning any secret values", () => {
    setEnv({
      GITHUB_APP_ID: "123",
      GITHUB_APP_PRIVATE_KEY: "-----BEGIN KEY-----\\nsecret-key-material\\n-----END KEY-----",
      GITHUB_ORG: "acme",
      GITHUB_WEBHOOK_SECRET: "webhook-secret-value",
      BLOB_READ_WRITE_TOKEN: "blob-token-value",
      INNGEST_EVENT_KEY: "inngest-key-value",
      VERCEL_ENV: "preview",
    });
    const status = getIntegrationStatus(person("admin"));
    expect(status).toEqual({
      github: { app: true, missing: [], org: "acme", webhooks: true, signIn: true, demo: false },
      storage: { driver: "blob" },
      jobs: { mode: "inngest-cloud" },
      auth: { bypass: false },
      environment: "preview",
    });
    const serialised = JSON.stringify(status);
    for (const secret of [
      "secret-key-material",
      "webhook-secret-value",
      "blob-token-value",
      "inngest-key-value",
      "test-client-secret",
    ]) {
      expect(serialised).not.toContain(secret);
    }
  });

  it("names missing GitHub settings and falls back to local disk and inline jobs", () => {
    setEnv({
      GITHUB_APP_ID: undefined,
      GITHUB_APP_PRIVATE_KEY: undefined,
      GITHUB_ORG: undefined,
      BLOB_READ_WRITE_TOKEN: undefined,
      INNGEST_EVENT_KEY: undefined,
      INNGEST_DEV: undefined,
      VERCEL_ENV: undefined,
    });
    const status = getIntegrationStatus(person("admin"));
    expect(status.github).toMatchObject({ app: false, missing: ["GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_ORG"] });
    expect(status.storage.driver).toBe("local");
    expect(status.jobs.mode).toBe("inline");
    expect(status.environment).toBe("local");
  });

  it("flags missing file storage on Vercel and the local Inngest dev server", () => {
    setEnv({ BLOB_READ_WRITE_TOKEN: undefined, VERCEL_ENV: "preview", INNGEST_EVENT_KEY: undefined, INNGEST_DEV: "1" });
    const status = getIntegrationStatus(person("admin"));
    expect(status.storage.driver).toBe("missing");
    expect(status.jobs.mode).toBe("inngest-dev");
  });

  it("shows the dev sign-in bypass, but never as on in production", () => {
    setEnv({ DEV_AUTH_BYPASS: "true", VERCEL_ENV: undefined });
    expect(getIntegrationStatus(person("admin")).auth.bypass).toBe(true);
    setEnv({ DEV_AUTH_BYPASS: "true", VERCEL_ENV: "production", BLOB_READ_WRITE_TOKEN: "x" });
    expect(getIntegrationStatus(person("admin")).auth.bypass).toBe(false);
  });

  it("reports demo GitHub only while the real app is missing, and never on production", () => {
    setEnv({ GITHUB_APP_ID: undefined, GITHUB_APP_PRIVATE_KEY: undefined, GITHUB_ORG: undefined, DEMO_MODE: "true", VERCEL_ENV: undefined });
    expect(getIntegrationStatus(person("admin")).github.demo).toBe(true);
    setEnv({ DEMO_MODE: "true", VERCEL_ENV: "production", BLOB_READ_WRITE_TOKEN: "x" });
    expect(getIntegrationStatus(person("admin")).github.demo).toBe(false);
    setEnv({ GITHUB_APP_ID: "1", GITHUB_APP_PRIVATE_KEY: "k", GITHUB_ORG: "acme", DEMO_MODE: "true", VERCEL_ENV: undefined });
    expect(getIntegrationStatus(person("admin")).github.demo).toBe(false);
  });

  it("is hidden from members and inactive admins (404)", () => {
    for (const actor of [person("member"), person("admin", false)]) {
      try {
        getIntegrationStatus(actor);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).status).toBe(404);
      }
    }
  });
});
