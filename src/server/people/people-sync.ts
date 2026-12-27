import { getEnv } from "@/server/config/env";
import type { GitHubGateway } from "@/server/github/gateway";
import { logger, type Logger } from "@/server/log/logger";
import { getPersonModel, getTeamModel } from "@/server/people/person.model";
import { getInvitationModel } from "@/server/people/invitation.model";
import { DEV_BYPASS_GITHUB_ID } from "@/server/people/people.service";
import { recordSyncEvent } from "@/server/sync/sync-log";

export type PeopleSyncResult = { added: number; updated: number; deactivated: number; teams: number };

/**
 * Brings people and teams in line with the GitHub org.
 * - New org members are added as Members (role is never changed by sync).
 * - People no longer in the org are deactivated, except bootstrap admins and the dev bypass person.
 * - Teams are replaced with GitHub's current list.
 * Every run is written to the sync log, success or failure.
 */
export async function syncPeopleFromGitHub(
  gh: GitHubGateway,
  options: { actor?: string; bootstrapAdmins?: readonly string[]; log?: Logger } = {},
): Promise<PeopleSyncResult> {
  const actor = options.actor ?? "system";
  const bootstrapAdmins = options.bootstrapAdmins ?? getEnv().BOOTSTRAP_ADMIN_LOGINS;
  const log = options.log ?? logger;

  try {
    const members = await gh.listOrgMembers();
    const People = await getPersonModel();
    const existing = await People.find(
      { githubId: { $in: members.map((m) => m.id) } },
      { githubId: 1, login: 1, avatarUrl: 1, name: 1, isActive: 1 },
    ).lean();
    const known = new Map(existing.map((p) => [p.githubId, p]));

    let added = 0;
    let updated = 0;
    for (const member of members) {
      const current = known.get(member.id);
      const name = current?.name ?? (await gh.getUserName(member.login).catch(() => null));
      if (!current) {
        await People.updateOne(
          { githubId: member.id },
          {
            $set: { login: member.login, avatarUrl: member.avatarUrl, name, isActive: true, updatedBy: actor },
            $setOnInsert: { githubId: member.id, role: "member", hasSignedIn: false, createdBy: actor },
          },
          { upsert: true },
        );
        added += 1;
        continue;
      }
      const changed =
        current.login !== member.login ||
        (current.avatarUrl ?? null) !== member.avatarUrl ||
        (current.name ?? null) !== name ||
        !current.isActive;
      if (changed) {
        await People.updateOne(
          { githubId: member.id },
          { $set: { login: member.login, avatarUrl: member.avatarUrl, name, isActive: true, updatedBy: actor } },
        );
        updated += 1;
      }
    }

    const memberIds = members.map((m) => m.id);
    // People on the invite list are let in by the workspace, not by org membership: never deactivate them here.
    const Invitations = await getInvitationModel();
    const invited = await Invitations.find({ status: { $in: ["pending", "accepted"] } }, { githubId: 1, loginLower: 1 }).lean();
    const invitedIds = invited.map((i) => i.githubId).filter((id): id is number => typeof id === "number");
    const invitedLogins = invited.map((i) => new RegExp(`^${escapeRegex(i.loginLower)}$`, "i"));
    const deactivation = await People.updateMany(
      {
        isActive: true,
        githubId: { $nin: [...memberIds, ...invitedIds, DEV_BYPASS_GITHUB_ID] },
        login: { $nin: [...bootstrapAdmins.map((login) => new RegExp(`^${escapeRegex(login)}$`, "i")), ...invitedLogins] },
      },
      { $set: { isActive: false, updatedBy: actor } },
    );

    const teams = await gh.listOrgTeams();
    const Teams = await getTeamModel();
    for (const team of teams) {
      await Teams.updateOne(
        { githubId: team.id },
        {
          $set: { slug: team.slug, name: team.name, memberGithubIds: team.memberIds, updatedBy: actor },
          $setOnInsert: { githubId: team.id, createdBy: actor },
        },
        { upsert: true },
      );
    }
    await Teams.deleteMany({ githubId: { $nin: teams.map((t) => t.id) } });

    const result = { added, updated, deactivated: deactivation.modifiedCount, teams: teams.length };
    await recordSyncEvent({
      kind: "people",
      direction: "in",
      status: "ok",
      actor,
      subject: gh.org,
      message: `${members.length} members (${added} new, ${updated} changed, ${result.deactivated} deactivated), ${teams.length} teams`,
    });
    log.info({ event: "people_synced", ...result }, "people synced from GitHub");
    return result;
  } catch (error) {
    await recordSyncEvent({ kind: "people", direction: "in", status: "failed", actor, subject: gh.org, message: "People sync failed", error });
    log.error({ event: "people_sync_failed", err: error }, "people sync failed");
    throw error;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
