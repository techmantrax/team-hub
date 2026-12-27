"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/server/auth/current-user";
import { getEnv } from "@/server/config/env";
import { getGitHubConnection } from "@/server/github/gateway";
import { runAction, type ActionState } from "@/server/http/action-state";
import { inviteMember, removeMember, revokeInvitation } from "@/server/people/invitations.service";

export async function inviteMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("member_invite", async () => {
    const connection = getGitHubConnection();
    const invite = await inviteMember(
      actor,
      { login: String(formData.get("login") ?? ""), role: String(formData.get("role") ?? "member") },
      connection.connected ? connection.gateway : null,
    );
    refresh();
    return `Invited ${invite.login}. They can sign in with that GitHub account now.`;
  });
}

export async function revokeInvitationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("invitation_revoke", async () => {
    await revokeInvitation(actor, String(formData.get("invitationId") ?? ""));
    refresh();
  });
}

export async function removeMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("member_remove", async () => {
    await removeMember(actor, String(formData.get("personId") ?? ""), getEnv().BOOTSTRAP_ADMIN_LOGINS);
    refresh();
  });
}
