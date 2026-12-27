import { Schema, type InferSchemaType } from "mongoose";
import { auditFields, modelGetter } from "@/server/db/model";
import { ROLES } from "@/server/people/person.model";

export const INVITATION_STATUSES = ["pending", "accepted", "revoked"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/**
 * The workspace's access list: a GitHub username an admin let in. There is no email:
 * the person signs in with that GitHub account. `githubId` is filled in when GitHub
 * can be asked at invite time (or at first sign-in), so a later username change still matches.
 */
const invitationSchema = new Schema(
  {
    login: { type: String, required: true },
    loginLower: { type: String, required: true },
    githubId: { type: Number, default: null },
    avatarUrl: { type: String, default: null },
    role: { type: String, enum: ROLES, required: true, default: "member" },
    status: { type: String, enum: INVITATION_STATUSES, required: true, default: "pending" },
    invitedBy: { type: String, required: true },
    invitedByLogin: { type: String, required: true },
    acceptedAt: { type: Date, default: null },
    acceptedPersonId: { type: String, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: String, default: null },
    ...auditFields,
  },
  { collection: "invitations", timestamps: true },
);
// One live (pending or accepted) invitation per username.
invitationSchema.index(
  { loginLower: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["pending", "accepted"] } } },
);
invitationSchema.index({ githubId: 1, status: 1 });

export type InvitationDoc = InferSchemaType<typeof invitationSchema>;
export const getInvitationModel = modelGetter<InvitationDoc>("Invitation", invitationSchema as Schema<InvitationDoc>);
