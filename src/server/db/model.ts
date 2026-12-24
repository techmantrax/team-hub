import type { Connection, Model, Schema } from "mongoose";
import { connectDb } from "@/server/db/mongo";
import { logger } from "@/server/log/logger";

/** Per connection: one "indexes are built" promise per model. */
const indexesReady = new WeakMap<Connection, Map<string, Promise<void>>>();

/**
 * Returns an async getter for a model bound to our database connection.
 *
 * The first call on a connection waits until the model's indexes exist, so no
 * query runs before its unique indexes do. If a build fails (e.g. duplicates
 * already in the collection), it is logged as an error and the model still works:
 * a missing unique index is a data problem someone has to look at, not a crash.
 * Note: indexes are not rebuilt if the database is dropped while a server runs.
 * Restart the server after wiping a local database.
 */
export function modelGetter<T>(name: string, schema: Schema<T>): () => Promise<Model<T>> {
  return async () => {
    const connection = await connectDb();
    const model = (connection.models[name] as Model<T> | undefined) ?? connection.model<T>(name, schema);
    let byName = indexesReady.get(connection);
    if (!byName) {
      byName = new Map();
      indexesReady.set(connection, byName);
    }
    let ready = byName.get(name);
    if (!ready) {
      ready = model.init().then(
        () => undefined,
        (error: unknown) => {
          logger.error(
            {
              event: "db_index_build_failed",
              model: name,
              reason: error instanceof Error ? error.message : String(error),
            },
            "Could not build the indexes for a collection",
          );
        },
      );
      byName.set(name, ready);
    }
    await ready;
    return model;
  };
}

/** Audit columns on every collection: who created / last changed the record. */
export const auditFields = {
  createdBy: { type: String, required: true, default: "system" },
  updatedBy: { type: String, required: true, default: "system" },
} as const;
