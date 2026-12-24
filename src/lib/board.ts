/** Board state helpers, shared by the drag-and-drop board. Pure, so they are unit-tested. */

export type BoardColumn = "todo" | "in_progress" | "review" | "done";

export const BOARD_COLUMNS: BoardColumn[] = ["todo", "in_progress", "review", "done"];

export type BoardData<Card extends { id: string; column: BoardColumn } = { id: string; column: BoardColumn }> = Record<
  BoardColumn,
  Card[]
>;

/**
 * Moves a card between columns: to `index` in the target (default: the top).
 * Returns the same board if the card isn't in `from`, so a stale move is harmless.
 * Moving back with the card's old index undoes a move exactly.
 */
export function relocate<Card extends { id: string; column: BoardColumn }>(
  board: BoardData<Card>,
  cardId: string,
  from: BoardColumn,
  to: BoardColumn,
  index = 0,
): BoardData<Card> {
  const card = board[from].find((c) => c.id === cardId);
  if (!card) return board;
  const rest = { ...board, [from]: board[from].filter((c) => c.id !== cardId) };
  const target = rest[to].filter((c) => c.id !== cardId);
  target.splice(Math.max(0, Math.min(index, target.length)), 0, { ...card, column: to });
  return { ...rest, [to]: target };
}
