import { describe, expect, it } from "vitest";
import { isBypassAllowed } from "@/server/auth/bypass-rule";

describe("isBypassAllowed", () => {
  it("is off unless asked for", () => {
    expect(isBypassAllowed({})).toBe(false);
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: "false" })).toBe(false);
  });

  it("is on locally when asked for", () => {
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: "true" })).toBe(true);
    expect(isBypassAllowed({ DEV_AUTH_BYPASS: true })).toBe(true);
  });

  it("is never on in any Vercel deployment, previews included", () => {
    for (const env of ["production", "preview", "development"]) {
      expect(isBypassAllowed({ DEV_AUTH_BYPASS: "true", VERCEL_ENV: env })).toBe(false);
    }
  });
});
