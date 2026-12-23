import type { Model, Schema } from "mongoose";
import { connectDb } from "@/server/db/mongo";

/** Returns an async getter for a model bound to our database connection. */
export function modelGetter<T>(name: string, schema: Schema<T>): () => Promise<Model<T>> {
  return async () => {
    const connection = await connectDb();
    return (connection.models[name] as Model<T> | undefined) ?? connection.model<T>(name, schema);
  };
}

/** Audit columns on every collection: who created / last changed the record. */
export const auditFields = {
  createdBy: { type: String, required: true, default: "system" },
  updatedBy: { type: String, required: true, default: "system" },
} as const;
