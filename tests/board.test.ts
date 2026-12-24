import { describe, expect, it } from "vitest";
import { relocate, type BoardData } from "@/lib/board";

const board = (): BoardData => ({
  todo: [
    { id: "a", column: "todo" },
    { id: "b", column: "todo" },
    { id: "c", column: "todo" },
  ],
  in_progress: [{ id: "d", column: "in_progress" }],
  review: [],
  done: [],
});

describe("relocate", () => {
  it("moves a card to the top of the target column and updates its column", () => {
    const next = relocate(board(), "b", "todo", "review");
    expect(next.todo.map((c) => c.id)).toEqual(["a", "c"]);
    expect(next.review).toEqual([{ id: "b", column: "review" }]);
  });

  it("puts a card back at its old position, so a failed move undoes exactly", () => {
    const start = board();
    const moved = relocate(start, "b", "todo", "in_progress");
    const undone = relocate(moved, "b", "in_progress", "todo", 1);
    expect(undone).toEqual(start);
  });

  it("does nothing when the card is not in the source column", () => {
    const start = board();
    expect(relocate(start, "zz", "todo", "done")).toBe(start);
    expect(relocate(start, "d", "todo", "done")).toBe(start);
  });

  it("clamps the index and never duplicates a card", () => {
    const next = relocate(board(), "a", "todo", "in_progress", 99);
    expect(next.in_progress.map((c) => c.id)).toEqual(["d", "a"]);
    expect(
      Object.values(next)
        .flat()
        .filter((c) => c.id === "a"),
    ).toHaveLength(1);
  });

  it("does not change the board it was given", () => {
    const start = board();
    const copy = structuredClone(start);
    relocate(start, "a", "todo", "done");
    expect(start).toEqual(copy);
  });
});
