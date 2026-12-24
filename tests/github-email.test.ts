import { describe, expect, it } from "vitest";
import { githubAccountEmail } from "@/server/auth/github-email";

describe("githubAccountEmail", () => {
  it("uses the email GitHub returned", () => {
    expect(githubAccountEmail({ id: 42, login: "octo", email: "octo@example.com" })).toBe("octo@example.com");
  });

  it("falls back to GitHub's no-reply address when the email is private", () => {
    expect(githubAccountEmail({ id: 42, login: "octo", email: null })).toBe("42+octo@users.noreply.github.com");
    expect(githubAccountEmail({ id: 42, login: "octo" })).toBe("42+octo@users.noreply.github.com");
    expect(githubAccountEmail({ id: "42", login: "octo", email: "  " })).toBe("42+octo@users.noreply.github.com");
  });
});
