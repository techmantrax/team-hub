import { isValidObjectId, Types } from "mongoose";
import {
  NOTIFICATION_REASONS,
  getActivityModel,
  getNotificationModel,
  type ActivityDoc,
  type ActivityKind,
  type NotificationReason,
} from "@/server/activity/activity.model";
import { AppError } from "@/server/http/errors";
import { logger, type Logger } from "@/server/log/logger";
import { getPersonModel } from "@/server/people/person.model";
import type { Person } from "@/server/people/people.service";
import { getProjectModel } from "@/server/projects/project.model";

export type ActivityActor = { githubId: number; login: string; avatarUrl: string | null; isBot: boolean };
export type ActivitySubject = {
  type: "issue" | "pull" | "wiki" | "document";
  key: string;
  id?: string | null;
  title: string;
  number?: number | null;
  repoName?: string | null;
  url?: string | null;
};
export type Recipient = { githubId?: number | null; login?: string | null; reason: NotificationReason };

export type ActivityInput = {
  projectId: string | Types.ObjectId;
  kind: ActivityKind;
  actor: ActivityActor | null;
  subject: ActivitySubject;
  detail?: string | null;
  notify?: Recipient[];
  at?: Date;
};

/** GitHub echoes our own writes back as webhooks from the app's bot; within this window they are dropped. */
const ECHO_WINDOW_MS = 2 * 60 * 1000;

export function actorFromPerson(person: Person): ActivityActor {
  return { githubId: person.githubId, login: person.login, avatarUrl: person.avatarUrl, isBot: false };
}

export function actorFromGitHub(
  user: { id: number; login: string; avatar_url?: string | null; type?: string } | null | undefined,
): ActivityActor | null {
  return user ? { githubId: user.id, login: user.login, avatarUrl: user.avatar_url ?? null, isBot: user.type === "Bot" } : null;
}

/**
 * Records an activity and notifies the people it concerns. Never throws: a failure here must
 * not undo the change that already happened on GitHub, so it is logged and skipped.
 *
 * Writes made from the workspace are recorded with the real person; GitHub then sends the same
 * change as a webhook from the app's bot. A bot event on a subject a person changed here in the
 * last two minutes is that echo and is dropped (and if the echo got in first, it is replaced).
 */
export async function recordActivity(input: ActivityInput, log: Logger = logger): Promise<string | null> {
  try {
    const Activity = await getActivityModel();
    const Notifications = await getNotificationModel();
    const at = input.at ?? new Date();
    const since = new Date(at.getTime() - ECHO_WINDOW_MS);
    const recent = { "subject.key": input.subject.key, at: { $gte: since } };

    if (input.actor?.isBot) {
      const byPerson = await Activity.exists({ ...recent, "actor.isBot": false });
      if (byPerson) return null;
    } else if (input.actor) {
      const echoes = await Activity.find({ ...recent, "actor.isBot": true }, { _id: 1 }).lean();
      if (echoes.length > 0) {
        const ids = echoes.map((e) => e._id);
        await Notifications.deleteMany({ activityId: { $in: ids } });
        await Activity.deleteMany({ _id: { $in: ids } });
      }
    }

    const doc = await Activity.create({
      projectId: input.projectId,
      kind: input.kind,
      actor: input.actor,
      subject: { id: null, number: null, repoName: null, url: null, ...input.subject },
      detail: input.detail ?? null,
      at,
    });

    const recipients = await resolveRecipients(input.notify ?? [], input.actor?.githubId ?? null);
    if (recipients.length > 0) {
      await Notifications.insertMany(
        recipients.map((r) => ({
          recipientGithubId: r.githubId,
          activityId: doc._id,
          projectId: input.projectId,
          reason: r.reason,
          at,
        })),
        { ordered: false },
      ).catch((error: unknown) => {
        if ((error as { code?: number }).code !== 11000) throw error;
      });
    }
    return doc._id.toString();
  } catch (error) {
    log.error(
      { event: "activity_record_failed", kind: input.kind, subject: input.subject.key, err: error },
      "activity not recorded",
    );
    return null;
  }
}

/** Only active workspace members are notified, never the person who did it, once each with the strongest reason. */
async function resolveRecipients(
  raw: Recipient[],
  actorGithubId: number | null,
): Promise<Array<{ githubId: number; reason: NotificationReason }>> {
  if (raw.length === 0) return [];
  const ids = raw.map((r) => r.githubId).filter((v): v is number => typeof v === "number" && v > 0);
  // GitHub usernames are letters, digits and hyphens; anything else can't match and is left out.
  const logins = raw.map((r) => r.login ?? "").filter((v) => /^[a-z\d-]{1,39}$/i.test(v));
  const People = await getPersonModel();
  const people = await People.find(
    {
      isActive: true,
      removedAt: null,
      $or: [{ githubId: { $in: ids } }, { login: { $in: logins.map((l) => new RegExp(`^${l}$`, "i")) } }],
    },
    { githubId: 1, login: 1 },
  ).lean();
  const byLogin = new Map(people.map((p) => [p.login.toLowerCase(), p.githubId]));
  const known = new Set(people.map((p) => p.githubId));

  const best = new Map<number, NotificationReason>();
  for (const r of raw) {
    const githubId = r.githubId && known.has(r.githubId) ? r.githubId : r.login ? byLogin.get(r.login.toLowerCase()) : undefined;
    if (!githubId || githubId === actorGithubId) continue;
    const current = best.get(githubId);
    if (!current || NOTIFICATION_REASONS.indexOf(r.reason) < NOTIFICATION_REASONS.indexOf(current)) best.set(githubId, r.reason);
  }
  return [...best.entries()].map(([githubId, reason]) => ({ githubId, reason }));
}

// ---------- reading ----------

export type ActivityItem = {
  id: string;
  kind: ActivityKind;
  actor: ActivityActor | null;
  subject: Required<ActivitySubject>;
  detail: string | null;
  at: Date;
  project: { id: string; slug: string; name: string };
  /** Where the subject opens: a workspace page, or GitHub for pull requests. */
  href: string | null;
};

type StoredActivity = ActivityDoc & { _id: Types.ObjectId };

function requireActive(actor: Person): void {
  if (!actor.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
}

export function hrefFor(subject: Pick<ActivitySubject, "type" | "id" | "url">, slug: string): string | null {
  if (subject.type === "pull") return subject.url ?? null;
  if (!subject.id) return null;
  const section = subject.type === "issue" ? "issues" : subject.type === "wiki" ? "wiki" : "docs";
  return `/projects/${slug}/${section}/${subject.id}`;
}

async function toItems(docs: StoredActivity[]): Promise<ActivityItem[]> {
  const Projects = await getProjectModel();
  const projectIds = [...new Set(docs.map((d) => d.projectId.toString()))];
  const projects = await Projects.find({ _id: { $in: projectIds } }, { slug: 1, name: 1 }).lean();
  const byId = new Map(projects.map((p) => [p._id.toString(), p]));
  const items: ActivityItem[] = [];
  for (const doc of docs) {
    const project = byId.get(doc.projectId.toString());
    if (!project) continue;
    const s = doc.subject;
    const subject = {
      type: s.type as ActivitySubject["type"],
      key: s.key,
      id: s.id ?? null,
      title: s.title,
      number: s.number ?? null,
      repoName: s.repoName ?? null,
      url: s.url ?? null,
    };
    items.push({
      id: doc._id.toString(),
      kind: doc.kind as ActivityKind,
      actor: doc.actor
        ? {
            githubId: doc.actor.githubId,
            login: doc.actor.login,
            avatarUrl: doc.actor.avatarUrl ?? null,
            isBot: doc.actor.isBot ?? false,
          }
        : null,
      subject,
      detail: doc.detail ?? null,
      at: doc.at,
      project: { id: project._id.toString(), slug: project.slug, name: project.name },
      href: hrefFor(subject, project.slug),
    });
  }
  return items;
}

function clampLimit(limit: number, max = 100): number {
  return Math.min(Math.max(Math.trunc(limit) || 1, 1), max);
}

export async function listProjectActivity(actor: Person, projectId: string, limit = 30): Promise<ActivityItem[]> {
  requireActive(actor);
  if (!isValidObjectId(projectId)) return [];
  const Activity = await getActivityModel();
  const docs = await Activity.find({ projectId: new Types.ObjectId(projectId) })
    .sort({ at: -1 })
    .limit(clampLimit(limit))
    .lean();
  return toItems(docs as StoredActivity[]);
}

/** Latest activity in every active project. */
export async function listRecentActivity(actor: Person, limit = 20): Promise<ActivityItem[]> {
  requireActive(actor);
  const Projects = await getProjectModel();
  const active = await Projects.find({ archivedAt: null }, { _id: 1 }).lean();
  const Activity = await getActivityModel();
  const docs = await Activity.find({ projectId: { $in: active.map((p) => p._id) } })
    .sort({ at: -1 })
    .limit(clampLimit(limit))
    .lean();
  return toItems(docs as StoredActivity[]);
}

// ---------- notifications ----------

export type NotificationItem = { id: string; reason: NotificationReason; readAt: Date | null; at: Date; activity: ActivityItem };

export async function listNotifications(
  actor: Person,
  options: { unreadOnly?: boolean; limit?: number } = {},
): Promise<NotificationItem[]> {
  requireActive(actor);
  const Notifications = await getNotificationModel();
  const filter: Record<string, unknown> = { recipientGithubId: actor.githubId };
  if (options.unreadOnly) filter.readAt = null;
  const docs = await Notifications.find(filter)
    .sort({ at: -1 })
    .limit(clampLimit(options.limit ?? 50, 200))
    .lean();
  if (docs.length === 0) return [];
  const Activity = await getActivityModel();
  const activities = await Activity.find({ _id: { $in: docs.map((d) => d.activityId) } }).lean();
  const items = new Map((await toItems(activities as StoredActivity[])).map((a) => [a.id, a]));
  return docs.flatMap((d) => {
    const activity = items.get(d.activityId.toString());
    return activity
      ? [{ id: d._id.toString(), reason: d.reason as NotificationReason, readAt: d.readAt ?? null, at: d.at, activity }]
      : [];
  });
}

export async function countUnreadNotifications(actor: Person): Promise<number> {
  if (!actor.isActive) return 0;
  const Notifications = await getNotificationModel();
  return Notifications.countDocuments({ recipientGithubId: actor.githubId, readAt: null });
}

/** Marks some (or all) of the person's own notifications read. Other people's are never touched. */
export async function markNotificationsRead(actor: Person, ids: string[] | "all"): Promise<number> {
  requireActive(actor);
  const Notifications = await getNotificationModel();
  const filter: Record<string, unknown> = { recipientGithubId: actor.githubId, readAt: null };
  if (ids !== "all") {
    const valid = ids.filter((id) => isValidObjectId(id)).slice(0, 200);
    if (valid.length === 0) return 0;
    filter._id = { $in: valid.map((id) => new Types.ObjectId(id)) };
  }
  const result = await Notifications.updateMany(filter, { $set: { readAt: new Date() } });
  return result.modifiedCount;
}

/** Opening a notification: marks it read and says where to go. Null if it isn't the person's. */
export async function openNotification(actor: Person, id: string): Promise<string | null> {
  requireActive(actor);
  if (!isValidObjectId(id)) return null;
  const Notifications = await getNotificationModel();
  const doc = await Notifications.findOne({ _id: id, recipientGithubId: actor.githubId }).lean();
  if (!doc) return null;
  if (!doc.readAt) await Notifications.updateOne({ _id: doc._id }, { $set: { readAt: new Date() } });
  const Activity = await getActivityModel();
  const activity = await Activity.findById(doc.activityId).lean();
  if (!activity) return "/notifications";
  const [item] = await toItems([activity as StoredActivity]);
  return item?.href ?? "/notifications";
}
