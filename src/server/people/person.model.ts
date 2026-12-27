import { Schema, type InferSchemaType } from "mongoose";
import { auditFields, modelGetter } from "@/server/db/model";

export const ROLES = ["admin", "member"] as const;
export type Role = (typeof ROLES)[number];

/**
 * A person in the team. Org members are synced from GitHub even before they sign in;
 * `authUserId` links to the Better Auth user once they do.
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
    /** Set when an admin removes the person: they can't sign in, whatever else would let them. */
    removedAt: { type: Date, default: null },
    removedBy: { type: String, default: null },
    ...auditFields,
  },
  { collection: "people", timestamps: true },
);

personSchema.index({ authUserId: 1 }, { unique: true, partialFilterExpression: { authUserId: { $type: "string" } } });
personSchema.index({ role: 1, isActive: 1 });

export type PersonDoc = InferSchemaType<typeof personSchema>;

export const getPersonModel = modelGetter<PersonDoc>("Person", personSchema as Schema<PersonDoc>);

const teamSchema = new Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    slug: { type: String, required: true },
    name: { type: String, required: true },
    memberGithubIds: { type: [Number], default: [] },
    ...auditFields,
  },
  { collection: "teams", timestamps: true },
);
teamSchema.index({ memberGithubIds: 1 });

export type TeamDoc = InferSchemaType<typeof teamSchema>;

export const getTeamModel = modelGetter<TeamDoc>("Team", teamSchema as Schema<TeamDoc>);
