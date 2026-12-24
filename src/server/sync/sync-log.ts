import { Schema, Types, type InferSchemaType } from "mongoose";
import { modelGetter } from "@/server/db/model";
import { AppError } from "@/server/http/errors";

export const SYNC_KINDS = ["people", "labels", "import", "webhook", "write"] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

/**
 * One row per sync attempt (people sync, label setup, issue import, webhook, write to GitHub).
 * The admin sync screen reads from here. Rows expire after 90 days.
 */
const syncEventSchema = new Schema(
  {
    kind: { type: String, enum: SYNC_KINDS, required: true },
    direction: { type: String, enum: ["in", "out"], required: true },
    status: { type: String, enum: ["ok", "failed"], required: true },
    repoId: { type: Schema.Types.ObjectId, ref: "Repo", default: null },
    subject: { type: String, default: null },
    message: { type: String, required: true },
    error: { type: String, default: null },
    attempts: { type: Number, default: 1 },
    actor: { type: String, default: "system" },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: "sync_events" },
);
syncEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });
syncEventSchema.index({ status: 1, createdAt: -1 });
syncEventSchema.index({ repoId: 1, createdAt: -1 });

export type SyncEventDoc = InferSchemaType<typeof syncEventSchema>;

export const getSyncEventModel = modelGetter<SyncEventDoc>("SyncEvent", syncEventSchema as Schema<SyncEventDoc>);

export type SyncEventInput = {
  kind: SyncKind;
  direction: "in" | "out";
  status: "ok" | "failed";
  message: string;
  repoId?: string | Types.ObjectId | null;
  subject?: string | null;
  error?: unknown;
  attempts?: number;
  actor?: string;
};

/** Error text safe to store and show to admins: message only, capped, no stack. */
export function describeError(error: unknown): string | null {
  if (error == null) return null;
  const status =
    typeof error === "object" && error !== null && "status" in error ? ` (HTTP ${String((error as { status: unknown }).status)})` : "";
  const message = error instanceof Error ? error.message : String(error);
  return `${message}${status}`.slice(0, 500);
}

export async function recordSyncEvent(input: SyncEventInput): Promise<void> {
  const SyncEvents = await getSyncEventModel();
  await SyncEvents.create({
    kind: input.kind,
    direction: input.direction,
    status: input.status,
    message: input.message,
    repoId: input.repoId ?? null,
    subject: input.subject ?? null,
    error: describeError(input.error),
    attempts: input.attempts ?? 1,
    actor: input.actor ?? "system",
  });
}

export type SyncEvent = {
  id: string;
  kind: SyncKind;
  direction: "in" | "out";
  status: "ok" | "failed";
  repoId: string | null;
  subject: string | null;
  message: string;
  error: string | null;
  attempts: number;
  createdAt: Date;
};

/** Admin sync screen: newest first. */
export async function listRecentSyncEvents(
  actor: { role: string; isActive: boolean },
  options: { onlyFailed?: boolean; repoId?: string; limit?: number } = {},
): Promise<SyncEvent[]> {
  if (!actor.isActive || actor.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Only admins can see the sync log.");
  }
  const SyncEvents = await getSyncEventModel();
  const filter: Record<string, unknown> = {};
  if (options.onlyFailed) filter.status = "failed";
  if (options.repoId) filter.repoId = options.repoId;
  const docs = await SyncEvents.find(filter).sort({ createdAt: -1 }).limit(options.limit ?? 50).lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    kind: d.kind as SyncKind,
    direction: d.direction as "in" | "out",
    status: d.status as "ok" | "failed",
    repoId: d.repoId ? d.repoId.toString() : null,
    subject: d.subject ?? null,
    message: d.message,
    error: d.error ?? null,
    attempts: d.attempts ?? 1,
    createdAt: d.createdAt as Date,
  }));
}
