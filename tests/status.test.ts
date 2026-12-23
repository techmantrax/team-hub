import { describe, expect, it } from "vitest";
import { columnFor, isStatusLabel, labelFor } from "@/server/issues/status";

describe("columnFor", () => {
  it("puts closed issues in Done whatever their labels", () => {
    expect(columnFor("closed", ["status: in-progress"])).toBe("done");
  });

  it("uses the status label, ignoring case and other labels", () => {
    expect(columnFor("open", ["bug", "Status: Review"])).toBe("review");
  });

  it("defaults to To do and picks the furthest column if there are several", () => {
    expect(columnFor("open", ["bug"])).toBe("todo");
    expect(columnFor("open", ["status: todo", "status: review", "status: in-progress"])).toBe("review");
  });

  it("maps columns to labels and back", () => {
    expect(labelFor("in_progress")).toBe("status: in-progress");
    expect(isStatusLabel("STATUS: TODO")).toBe(true);
    expect(isStatusLabel("bug")).toBe(false);
  });
});
