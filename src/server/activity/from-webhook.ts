import type { Types } from "mongoose";
import { actorFromGitHub, recordActivity, type ActivitySubject, type Recipient } from "@/server/activity/activity.service";
import { mentionsIn } from "@/server/activity/mentions";
import type { GhComment, GhIssue } from "@/server/github/gateway";
import { getIssueModel } from "@/server/issues/issue.model";
import { columnFor, isStatusLabel } from "@/server/issues/status";

type GhUser = { id: number; login: string; avatar_url?: string | null; type?: string };

export type WebhookActivityPayload = {
  action?: string;
  sender?: GhUser;
  issue?: GhIssue;
  comment?: GhComment;
  label?: { name: string };
  assignee?: GhUser | null;
  requested_reviewer?: GhUser | null;
  pull_request?: { id?: number; number: number; title?: string; html_url?: string; merged?: boolean; user?: GhUser | null };
};

type Repo = { _id: Types.ObjectId; projectId?: Types.ObjectId | null; name: string };

function mentioned(text: string | null | undefined): Recipient[] {
  return mentionsIn(text).map((login) => ({ login, reason: "mentioned" as const }));
}

function watchers(issue: GhIssue, reason: Recipient["reason"]): Recipient[] {
  const people = [issue.user, ...(issue.assignees ?? [])].filter((u): u is NonNullable<typeof u> => Boolean(u));
  return people.map((u) => ({ githubId: u.id, reason }));
}

async function issueSubject(repo: Repo, issue: GhIssue): Promise<ActivitySubject> {
  const stored = await (await getIssueModel()).findOne({ githubId: issue.id }, { _id: 1 }).lean();
  return {
    type: "issue",
    key: `issue:${issue.id}`,
    id: stored?._id.toString() ?? null,
    title: issue.title,
    number: issue.number,
    repoName: repo.name,
    url: issue.html_url,
  };
}

/**
 * Activity (and notifications) for a change made on GitHub. Called after the change is applied,
 * so links point at our copy. Events not listed here (edits, label noise) are not activity.
 */
export async function activityFromWebhook(event: string, payload: WebhookActivityPayload, repo: Repo): Promise<void> {
  if (!repo.projectId) return;
  const actor = actorFromGitHub(payload.sender);
  const base = { projectId: repo.projectId, actor };

  if (event === "issues" && payload.issue && !payload.issue.pull_request) {
    const issue = payload.issue;
    const subject = await issueSubject(repo, issue);
    switch (payload.action) {
      case "opened":
        await recordActivity({
          ...base,
          kind: "issue_opened",
          subject,
          notify: [
            ...(issue.assignees ?? []).filter(Boolean).map((a) => ({ githubId: a!.id, reason: "assigned" as const })),
            ...mentioned(issue.body),
          ],
        });
        return;
      case "closed":
        await recordActivity({
          ...base,
          kind: "issue_closed",
          subject,
          detail: "done",
          notify: watchers(issue, "state_changed"),
        });
        return;
      case "reopened":
        await recordActivity({ ...base, kind: "issue_reopened", subject, notify: watchers(issue, "state_changed") });
        return;
      case "assigned":
        if (!payload.assignee) return;
        await recordActivity({
          ...base,
          kind: "issue_assigned",
          subject,
          detail: payload.assignee.login,
          notify: [{ githubId: payload.assignee.id, reason: "assigned" }],
        });
        return;
      case "labeled":
        if (!payload.label || !isStatusLabel(payload.label.name) || issue.state === "closed") return;
        await recordActivity({ ...base, kind: "issue_moved", subject, detail: columnFor("open", [payload.label.name]) });
        return;
      default:
        return;
    }
  }

  if (
    event === "issue_comment" &&
    payload.action === "created" &&
    payload.issue &&
    payload.comment &&
    !payload.issue.pull_request
  ) {
    await recordActivity({
      ...base,
      kind: "issue_commented",
      subject: await issueSubject(repo, payload.issue),
      detail: (payload.comment.body ?? "").slice(0, 200),
      notify: [...watchers(payload.issue, "commented"), ...mentioned(payload.comment.body)],
    });
    return;
  }

  if (event === "pull_request" && payload.pull_request?.id && payload.pull_request.title && payload.pull_request.html_url) {
    const pull = payload.pull_request;
    const subject: ActivitySubject = {
      type: "pull",
      key: `pull:${pull.id}`,
      title: pull.title!,
      number: pull.number,
      repoName: repo.name,
      url: pull.html_url,
    };
    const author: Recipient[] = pull.user ? [{ githubId: pull.user.id, reason: "state_changed" }] : [];
    if (payload.action === "opened") await recordActivity({ ...base, kind: "pull_opened", subject });
    else if (payload.action === "closed")
      await recordActivity({ ...base, kind: pull.merged ? "pull_merged" : "pull_closed", subject, notify: author });
    else if (payload.action === "review_requested" && payload.requested_reviewer) {
      await recordActivity({
        ...base,
        kind: "pull_review_requested",
        subject,
        detail: payload.requested_reviewer.login,
        notify: [{ githubId: payload.requested_reviewer.id, reason: "review_requested" }],
      });
    }
  }
}
