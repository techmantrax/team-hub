"use client";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ArrowRightLeft, GitMerge, GitPullRequest, Loader2, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { moveIssueAction } from "@/actions/issues";
import { AvatarStack } from "@/components/common/user-avatar";
import { PriorityIcon, TypeIcon } from "@/components/issues/issue-fields";
import { IssueLabel } from "@/components/issues/issue-label";
import { COLUMN_LABELS, IssueStatusIcon, type IssueColumn } from "@/components/issues/issue-status";
import { CiStatus } from "@/components/pulls/pull-status";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate } from "@/lib/format";
import { BOARD_COLUMNS, relocate, type BoardData } from "@/lib/board";
import { cn } from "@/lib/utils";
import { isFieldLabel } from "@/server/issues/fields";
import type { IssueCard } from "@/server/issues/issues.service";

const STATUS_PREFIX = "status:";

/**
 * The Kanban board. Cards move the moment they are dropped (or picked in the
 * "Move to" menu); GitHub is updated in the background. If GitHub refuses, the
 * card goes back and the reason is shown. The server's next render is the truth.
 */
export function IssueBoard({
  projectId,
  slug,
  initial,
  doneShownSince,
}: {
  projectId: string;
  slug: string;
  initial: BoardData<IssueCard>;
  doneShownSince: Date;
}) {
  const [board, setBoard] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());
  const [, startTransition] = useTransition();

  // A fresh server render (after a move, or a webhook) replaces local state.
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setBoard(initial);
  }

  // While a move is still saving to GitHub, warn before the tab is closed or reloaded.
  useEffect(() => {
    if (moving.size === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [moving]);

  const sensors = useSensors(
    // A few pixels of movement before a drag starts, so clicks on the title still open the issue.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // On touch screens a short press starts a drag; a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
  );

  const findColumn = (cardId: string): IssueColumn | null =>
    BOARD_COLUMNS.find((column) => board[column].some((card) => card.id === cardId)) ?? null;

  const activeCard = activeId ? BOARD_COLUMNS.flatMap((c) => board[c]).find((card) => card.id === activeId) : undefined;

  function move(cardId: string, to: IssueColumn) {
    const from = findColumn(cardId);
    if (!from || from === to || moving.has(cardId)) return;
    const card = board[from].find((c) => c.id === cardId)!;
    const originalIndex = board[from].indexOf(card);

    setBoard((current) => relocate(current, cardId, from, to));
    setMoving((current) => new Set(current).add(cardId));

    startTransition(async () => {
      const form = new FormData();
      form.set("projectId", projectId);
      form.set("issueId", cardId);
      form.set("column", to);
      const result = await moveIssueAction({}, form);
      if (result.error) {
        setBoard((current) => relocate(current, cardId, to, from, originalIndex));
        toast.error(`Couldn't move #${card.number} to ${COLUMN_LABELS[to]}`, { description: result.error });
      }
      setMoving((current) => {
        const next = new Set(current);
        next.delete(cardId);
        return next;
      });
    });
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (event.over) move(String(event.active.id), event.over.id as IssueColumn);
  }

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {BOARD_COLUMNS.map((column) => (
          <Column key={column} column={column} count={board[column].length} doneShownSince={doneShownSince}>
            {board[column].map((card) => (
              <DraggableCard
                key={card.id}
                card={card}
                slug={slug}
                column={column}
                moving={moving.has(card.id)}
                onMove={(to) => move(card.id, to)}
              />
            ))}
          </Column>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{activeCard ? <CardBody card={activeCard} slug={slug} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({
  column,
  count,
  doneShownSince,
  children,
}: {
  column: IssueColumn;
  count: number;
  doneShownSince: Date;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column });
  return (
    <section
      ref={setNodeRef}
      aria-label={COLUMN_LABELS[column]}
      className={cn(
        "flex min-h-40 min-w-0 flex-col rounded-lg bg-surface p-2 transition-colors duration-150",
        isOver && "bg-accent ring-1 ring-ring/30",
      )}
    >
      <h2 className="flex h-8 items-center gap-2 px-1.5 text-[13px] font-semibold">
        <IssueStatusIcon column={column} />
        {COLUMN_LABELS[column]}
        <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
      </h2>
      {column === "done" ? (
        <p className="px-1.5 pb-1 text-[11px] text-muted-foreground">Closed since {formatDate(doneShownSince)}</p>
      ) : null}
      <ul className="flex flex-1 flex-col gap-2">{children}</ul>
      {count === 0 ? <p className="px-1.5 py-3 text-xs text-muted-foreground">Drop issues here</p> : null}
    </section>
  );
}

function DraggableCard({
  card,
  slug,
  column,
  moving,
  onMove,
}: {
  card: IssueCard;
  slug: string;
  column: IssueColumn;
  moving: boolean;
  onMove: (to: IssueColumn) => void;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: card.id, disabled: moving });
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn("touch-manipulation", isDragging && "opacity-40", !moving && "cursor-grab active:cursor-grabbing")}
    >
      <CardBody card={card} slug={slug} column={column} moving={moving} onMove={onMove} />
    </li>
  );
}

function CardBody({
  card,
  slug,
  column,
  moving = false,
  overlay = false,
  onMove,
}: {
  card: IssueCard;
  slug: string;
  column?: IssueColumn;
  moving?: boolean;
  overlay?: boolean;
  onMove?: (to: IssueColumn) => void;
}) {
  const labels = card.labels.filter((l) => !l.name.toLowerCase().startsWith(STATUS_PREFIX) && !isFieldLabel(l.name));
  return (
    <div
      className={cn(
        "space-y-2 rounded-md border bg-card p-3 shadow-xs transition-[border-color,box-shadow] hover:border-foreground/20",
        overlay && "cursor-grabbing border-foreground/20 shadow-lg",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {card.priority ? <PriorityIcon priority={card.priority} /> : null}
          {card.type ? <TypeIcon type={card.type} /> : null}
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {card.repoName}#{card.number}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          {moving ? <Loader2 className="size-3 animate-spin text-muted-foreground" aria-label="Saving to GitHub" /> : null}
          <AvatarStack people={card.assignees} size={18} />
        </span>
      </div>
      <Link
        href={`/projects/${slug}/issues/${card.id}`}
        draggable={false}
        className="block text-[13px] leading-snug font-medium hover:underline"
      >
        {card.title}
      </Link>
      {labels.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {labels.map((l) => (
            <IssueLabel key={l.name} name={l.name} color={l.color} />
          ))}
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2.5 text-[11px] text-muted-foreground">
          {card.pulls ? (
            <span
              className="inline-flex items-center gap-1"
              title={`${card.pulls.total} pull request${card.pulls.total === 1 ? "" : "s"}${card.pulls.merged ? `, ${card.pulls.merged} merged` : ""}`}
            >
              {card.pulls.open === 0 && card.pulls.merged > 0 ? (
                <GitMerge className="size-3 text-primary" aria-hidden />
              ) : (
                <GitPullRequest className="size-3" aria-hidden />
              )}
              <span className="tabular-nums">{card.pulls.total}</span>
              <span className="sr-only">pull requests</span>
              <CiStatus ci={card.pulls.ci} className="ml-0.5 [&_svg]:size-3" />
            </span>
          ) : null}
          {card.commentsCount > 0 ? (
            <>
              <MessageSquare className="size-3" aria-hidden />
              <span className="tabular-nums">{card.commentsCount}</span>
              <span className="sr-only">comments</span>
            </>
          ) : null}
        </span>
        {column && onMove ? <MoveMenu column={column} disabled={moving} onMove={onMove} number={card.number} /> : null}
      </div>
    </div>
  );
}

/** Keyboard- and screen-reader-friendly way to move a card, the same as dragging it. */
function MoveMenu({
  column,
  disabled,
  number,
  onMove,
}: {
  column: IssueColumn;
  disabled: boolean;
  number: number;
  onMove: (to: IssueColumn) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          disabled={disabled}
          aria-label={`Move #${number}`}
          className="text-muted-foreground"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <ArrowRightLeft />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={column} onValueChange={(value) => onMove(value as IssueColumn)}>
          {BOARD_COLUMNS.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              <IssueStatusIcon column={option} />
              {COLUMN_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
