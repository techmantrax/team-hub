import { Schema, type InferSchemaType, type Model } from "mongoose";
import { connectDb } from "@/server/db/mongo";

export const ROLES = ["admin", "member"] as const;
export type Role = (typeof ROLES)[number];

/**
 * A person in the team. Synced from GitHub (M2 adds org members who have not
 * signed in yet). `authUserId` links to the Better Auth user once they sign in.
 */
const personSchema = new Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    login: { type: String, required: true, index: true },
    name: { type: String, default: null },
    avatarUrl: { type: String, default: null },
    role: { type: String, enum: ROLES, required: true, default: "member" },
    isActive: { type: Boolean, required: true, default: true },
    hasSignedIn: { type: Boolean, required: true, default: false },
    authUserId: { type: String, default: undefined },
    lastSeenAt: { type: Date, default: null },
    createdBy: { type: String, required: true, default: "system" },
    updatedBy: { type: String, required: true, default: "system" },
  },
  { collection: "people", timestamps: true },
);

personSchema.index({ authUserId: 1 }, { unique: true, partialFilterExpression: { authUserId: { $type: "string" } } });
personSchema.index({ role: 1, isActive: 1 });

export type PersonDoc = InferSchemaType<typeof personSchema>;

export async function getPersonModel(): Promise<Model<PersonDoc>> {
  const connection = await connectDb();
  return (connection.models.Person as Model<PersonDoc> | undefined) ?? connection.model<PersonDoc>("Person", personSchema);
}
