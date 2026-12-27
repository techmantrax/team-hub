"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/current-user";
import { getGitHubConnection, type GitHubGateway } from "@/server/github/gateway";
import { runAction, type ActionState } from "@/server/http/action-state";
import { AppError } from "@/server/http/errors";
import { addComment, createIssue, editIssue, moveIssue, setAssignees, setIssueField } from "@/server/issues/issues.service";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

function gateway(): GitHubGateway {
  const connection = getGitHubConnection();
  if (!connection.connected) throw new AppError(503, "GITHUB_NOT_CONNECTED", "GitHub is not connected yet.");
  return connection.gateway;
}

export async function createIssueAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  let target = "";
  const state = await runAction("issue_create", async () => {
    const projectId = text(formData, "projectId");
    const issueId = await createIssue(actor, gateway(), projectId, {
      repoId: text(formData, "repoId"),
      title: text(formData, "title"),
      body: text(formData, "body"),
      column: text(formData, "column") || "todo",
      type: text(formData, "type"),
      priority: text(formData, "priority"),
    });
    target = `/projects/${text(formData, "slug")}/issues/${issueId}`;
  });
  if (target) redirect(target);
  return state;
}

export async function editIssueAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("issue_edit", async () => {
    await editIssue(actor, gateway(), text(formData, "projectId"), text(formData, "issueId"), {
      title: text(formData, "title"),
      body: text(formData, "body"),
    });
    refresh();
    return "Saved to GitHub.";
  });
}

export async function moveIssueAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("issue_move", async () => {
    await moveIssue(actor, gateway(), text(formData, "projectId"), text(formData, "issueId"), text(formData, "column"));
    refresh();
  });
}

export async function setIssueFieldAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("issue_field", async () => {
    const field = text(formData, "field") === "type" ? "type" : "priority";
    await setIssueField(actor, gateway(), text(formData, "projectId"), text(formData, "issueId"), field, text(formData, "value"));
    refresh();
  });
}

export async function setAssigneesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("issue_assign", async () => {
    const logins = formData.getAll("assignees").map(String);
    await setAssignees(actor, gateway(), text(formData, "projectId"), text(formData, "issueId"), logins);
    refresh();
    return "Saved to GitHub.";
  });
}

export async function addCommentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireUser();
  return runAction("issue_comment", async () => {
    await addComment(actor, gateway(), text(formData, "projectId"), text(formData, "issueId"), text(formData, "body"));
    refresh();
    return "Comment posted.";
  });
}
