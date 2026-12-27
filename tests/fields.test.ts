import { describe, expect, it } from "vitest";
import { isFieldLabel, labelMatcher, priorityFor, priorityLabel, priorityRank, typeFor, typeLabel } from "@/server/issues/fields";

describe("issue type and priority labels", () => {
  it("reads type and priority from labels, ignoring case and other labels", () => {
    expect(typeFor(["status: todo", "Type: Bug"])).toBe("bug");
    expect(priorityFor(["PRIORITY: high", "frontend"])).toBe("high");
    expect(typeFor(["bug"])).toBeNull();
    expect(priorityFor([])).toBeNull();
  });

  it("picks one when GitHub has two: bug over feature, the more urgent priority", () => {
    expect(typeFor(["type: task", "type: bug"])).toBe("bug");
    expect(priorityFor(["priority: low", "priority: urgent", "priority: medium"])).toBe("urgent");
  });

  it("maps values to label names and sorts no priority last", () => {
    expect(typeLabel("feature").name).toBe("type: feature");
    expect(priorityLabel("medium").name).toBe("priority: medium");
    expect([null, "low", "urgent"].map((p) => priorityRank(p as never))).toEqual([4, 3, 0]);
    expect(isFieldLabel("Priority: Low")).toBe(true);
    expect(isFieldLabel("status: todo")).toBe(false);
  });

  it("matches label names exactly, case-insensitive", () => {
    const match = labelMatcher(priorityLabel("high"));
    expect(match.test("Priority: High")).toBe(true);
    expect(match.test("priority: higher")).toBe(false);
  });
});

describe("formatRelative", () => {
  it("says how long ago, then falls back to the date", async () => {
    const { formatRelative } = await import("@/lib/format");
    const now = new Date("2026-12-27T12:00:00Z");
    const ago = (ms: number) => formatRelative(new Date(now.getTime() - ms), now);
    expect(ago(10_000)).toBe("just now");
    expect(ago(5 * 60_000)).toBe("5 min ago");
    expect(ago(3 * 3_600_000)).toBe("3 h ago");
    expect(ago(30 * 3_600_000)).toBe("yesterday");
    expect(ago(4 * 86_400_000)).toBe("4 days ago");
    expect(ago(30 * 86_400_000)).toBe("27 Nov 2026");
  });
});
