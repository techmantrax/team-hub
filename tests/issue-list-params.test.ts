import { describe, expect, it } from "vitest";
import { projectTabFor } from "@/components/layout/nav-config";
import { isFiltered, listHref, parseIssueListParams, toListFilters } from "@/server/issues/list-params";

describe("issue list URL params", () => {
  it("reads known values and drops unknown or unsafe ones", () => {
    const p = parseIssueListParams({
      state: "closed",
      type: "bug",
      priority: "asap",
      assignee: "me",
      repo: "x",
      sort: "priority",
      project: "Bad Slug!",
    });
    expect(p).toMatchObject({
      state: "closed",
      type: "bug",
      priority: "",
      assignee: "me",
      repo: "",
      sort: "priority",
      project: "",
    });
    expect(parseIssueListParams({ column: "done", state: ["all", "open"] })).toMatchObject({ column: "", state: "all" });
  });

  it("turns 'me' into the signed-in person and numbers into GitHub ids", () => {
    expect(toListFilters(parseIssueListParams({ assignee: "me" }), 42).assignee).toBe(42);
    expect(toListFilters(parseIssueListParams({ assignee: "7" }), 42).assignee).toBe(7);
    expect(toListFilters(parseIssueListParams({ assignee: "none" }), 42).assignee).toBe("none");
    expect(toListFilters(parseIssueListParams({}), 42)).toMatchObject({ state: "open", sort: "updated", type: undefined });
  });

  it("builds short links that keep the other filters", () => {
    const p = parseIssueListParams({ type: "bug", q: "login" });
    expect(listHref("/issues", p, { state: "closed" })).toBe("/issues?q=login&state=closed&type=bug");
    expect(listHref("/issues", parseIssueListParams({}))).toBe("/issues");
    expect(isFiltered(p)).toBe(true);
    expect(isFiltered(parseIssueListParams({ state: "all", sort: "created" }))).toBe(false);
  });
});

describe("project tabs", () => {
  it("puts single issue pages under Issues and knows the Backlog", () => {
    expect(projectTabFor("/projects/web/issues", "web")).toBe("issues");
    expect(projectTabFor("/projects/web/issues/abc", "web")).toBe("issues");
    expect(projectTabFor("/projects/web/backlog", "web")).toBe("backlog");
    expect(projectTabFor("/projects/web/board", "web")).toBe("board");
  });
});
