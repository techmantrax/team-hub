import { describe, expect, it } from "vitest";
import { isBypassAllowed } from "@/server/auth/bypass-rule";

describe("isBypassAllowed", () => {
  it("is off unless asked for", () => {
    expect(isBypassAllowed({})).toBe(false);
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: "false" })).toBe(false);
  });

  it("is on locally and on Vercel previews when asked for", () => {
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: "true" })).toBe(true);
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: true, VERCEL_ENV: "preview" })).toBe(true);
  });

  it("is never on in Vercel production", () => {
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: "true", VERCEL_ENV: "production" })).toBe(false);
  });
});
