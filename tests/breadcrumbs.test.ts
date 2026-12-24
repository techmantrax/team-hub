import { describe, expect, it } from "vitest";
import { resolveBreadcrumbs, type CrumbLookups } from "@/lib/breadcrumbs";

const lookups: CrumbLookups = {
  project: async (slug) => (slug === "website" ? { id: "p1", name: "Website" } : null),
  issue: async (projectId, id) => (projectId === "p1" && id === "i1" ? { number: 42, title: "Fix login" } : null),
  document: async (projectId, id) => (projectId === "p1" && id === "d1" ? "Brief.pdf" : null),
  wikiPage: async (projectId, id) => {
    if (id === "boom") throw new Error("db down");
    return projectId === "p1" && id === "w1" ? "Onboarding" : null;
  },
};

const labels = async (path: string) => (await resolveBreadcrumbs(path.split("/").filter(Boolean), lookups)).map((c) => c.label);

describe("resolveBreadcrumbs", () => {
  it("names top-level pages and leaves the current page unlinked", async () => {
    const crumbs = await resolveBreadcrumbs(["projects"], lookups);
    expect(crumbs).toEqual([{ label: "Projects" }]);
  });

  it("links every crumb except the last", async () => {
    const crumbs = await resolveBreadcrumbs(["projects", "website", "wiki", "w1", "edit"], lookups);
    expect(crumbs.map((c) => c.label)).toEqual(["Projects", "Website", "Wiki", "Onboarding", "Edit"]);
    expect(crumbs.slice(0, -1).every((c) => c.href)).toBe(true);
    expect(crumbs.at(-1)?.href).toBeUndefined();
    expect(crumbs[3].href).toBe("/projects/website/wiki/w1");
  });

  it("uses names from the lookups for issues and documents", async () => {
    expect(await labels("/projects/website/issues/i1")).toEqual(["Projects", "Website", "Issues", "#42 Fix login"]);
    expect(await labels("/projects/website/docs/d1")).toEqual(["Projects", "Website", "Documents", "Brief.pdf"]);
    expect(await labels("/projects/website/issues/new")).toEqual(["Projects", "Website", "Issues", "New issue"]);
    expect(await labels("/projects/new")).toEqual(["Projects", "New project"]);
  });

  it("points the Issues crumb at the board until the issue list exists", async () => {
    const crumbs = await resolveBreadcrumbs(["projects", "website", "issues", "i1"], lookups);
    expect(crumbs[2].href).toBe("/projects/website/board");
  });

  it("falls back to generic labels for unknown or failing lookups", async () => {
    expect(await labels("/projects/nope/wiki/w1")).toEqual(["Projects", "nope", "Wiki", "Page"]);
    expect(await labels("/projects/website/wiki/boom")).toEqual(["Projects", "Website", "Wiki", "Page"]);
    expect(await labels("/projects/website/docs/zzz")).toEqual(["Projects", "Website", "Documents", "Document"]);
  });

  it("handles settings pages", async () => {
    expect(await labels("/settings/synchronization")).toEqual(["Settings", "Synchronization"]);
    expect(await labels("/settings/unknown")).toEqual(["Settings", "Settings"]);
  });

  it("returns nothing for paths outside the workspace", async () => {
    expect(await labels("/api/inngest")).toEqual([]);
    expect(await labels("/")).toEqual([]);
  });

  it("clips very long names", async () => {
    const long: CrumbLookups = { ...lookups, project: async () => ({ id: "p1", name: "x".repeat(200) }) };
    const crumbs = await resolveBreadcrumbs(["projects", "long"], long);
    expect(crumbs[1].label.length).toBeLessThanOrEqual(60);
    expect(crumbs[1].label.endsWith("…")).toBe(true);
  });
});
