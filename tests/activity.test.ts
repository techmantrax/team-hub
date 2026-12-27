import { sign } from "@octokit/webhooks-methods";
import { beforeEach, describe, expect, it } from "vitest";
import { getActivityModel, getNotificationModel } from "@/server/activity/activity.model";
import {
  countUnreadNotifications,
  listNotifications,
  listProjectActivity,
  listRecentActivity,
  markNotificationsRead,
  openNotification,
  recordActivity,
  type ActivityActor,
} from "@/server/activity/activity.service";
import { mentionsIn } from "@/server/activity/mentions";
import { getCommentModel, getIssueModel } from "@/server/issues/issue.model";
import { addComment, createIssue, moveIssue, setAssignees } from "@/server/issues/issues.service";
import { getPersonModel } from "@/server/people/person.model";
import { recordSignIn, type Person } from "@/server/people/people.service";
import { getProjectModel, getRepoModel } from "@/server/projects/project.model";
import { createProject, linkRepo, setProjectArchived, type Project, type Repo } from "@/server/projects/projects.service";
import { getDeliveryModel, processDelivery, receiveWebhook } from "@/server/sync/webhooks";
import { createPage } from "@/server/wiki/wiki.service";
import { FakeGitHub, ghComment, ghIssue, repo } from "./helpers/fake-github";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

let admin: Person;
let dev: Person;
let gh: FakeGitHub;
let project: Project;
let web: Repo;

beforeEach(async () => {
  for (const get of [
    getPersonModel,
    getProjectModel,
    getRepoModel,
    getIssueModel,
    getCommentModel,
    getActivityModel,
    getNotificationModel,
    getDeliveryModel,
  ] as const) {
    await (await (get as () => Promise<{ deleteMany: (f: object) => Promise<unknown> }>)()).deleteMany({});
  }
  admin = await recordSignIn({
    githubId: 1,
    login: "boss",
    name: "The Boss",
    avatarUrl: null,
    authUserId: "a1",
    isBootstrapAdmin: true,
  });
  dev = await recordSignIn({
    githubId: 2,
    login: "Dev1",
    name: null,
    avatarUrl: null,
    authUserId: "a2",
    isBootstrapAdmin: false,
  });
  gh = new FakeGitHub();
  gh.repos = [repo(100, "web")];
  project = await createProject(admin, { name: "Website" });
  web = await linkRepo(admin, project.id, 100, gh);
});

const bot: ActivityActor = { githubId: 999, login: "workspace[bot]", avatarUrl: null, isBot: true };
const person = (p: Person): ActivityActor => ({ githubId: p.githubId, login: p.login, avatarUrl: null, isBot: false });
const subject = { type: "issue" as const, key: "issue:77", id: null, title: "Thing", number: 7 };

describe("mentionsIn", () => {
  it("finds @usernames, not emails, code or duplicates", () => {
    expect(mentionsIn("Hi @Dev1 and @boss, cc @dev1. mail a@b.com `@nope` ```\n@nope2\n``` (@ok-name)")).toEqual([
      "dev1",
      "boss",
      "ok-name",
    ]);
    expect(mentionsIn("")).toEqual([]);
    expect(mentionsIn("@-bad @bad- trailing")).toEqual([]);
  });
});

describe("recordActivity", () => {
  it("notifies active members once with the strongest reason, never the actor or strangers", async () => {
    await recordSignIn({ githubId: 3, login: "gone", name: null, avatarUrl: null, authUserId: "a3", isBootstrapAdmin: false });
    await (await getPersonModel()).updateOne({ githubId: 3 }, { $set: { isActive: false } });
    await recordActivity({
      projectId: project.id,
      kind: "issue_commented",
      actor: person(admin),
      subject,
      notify: [
        { githubId: 2, reason: "commented" },
        { login: "dev1", reason: "mentioned" },
        { login: "BOSS", reason: "mentioned" },
        { login: "gone", reason: "mentioned" },
        { login: "stranger", reason: "mentioned" },
        { login: "bad.login$", reason: "mentioned" },
      ],
    });
    const notes = await (await getNotificationModel()).find().lean();
    expect(notes.map((n) => [n.recipientGithubId, n.reason])).toEqual([[2, "mentioned"]]);
  });

  it("drops GitHub's bot echo of a change made here, and replaces an echo that arrived first", async () => {
    await recordActivity({
      projectId: project.id,
      kind: "issue_closed",
      actor: person(admin),
      subject,
      notify: [{ githubId: 2, reason: "state_changed" }],
    });
    expect(
      await recordActivity({
        projectId: project.id,
        kind: "issue_closed",
        actor: bot,
        subject,
        notify: [{ githubId: 2, reason: "state_changed" }],
      }),
    ).toBeNull();
    expect(await (await getActivityModel()).countDocuments()).toBe(1);

    const other = { ...subject, key: "issue:88" };
    await recordActivity({
      projectId: project.id,
      kind: "issue_commented",
      actor: bot,
      subject: other,
      notify: [{ githubId: 1, reason: "commented" }],
    });
    await recordActivity({
      projectId: project.id,
      kind: "issue_commented",
      actor: person(admin),
      subject: other,
      notify: [{ githubId: 2, reason: "commented" }],
    });
    const onOther = await (await getActivityModel()).find({ "subject.key": "issue:88" }).lean();
    expect(onOther.map((a) => a.actor?.login)).toEqual(["boss"]);
    expect((await (await getNotificationModel()).find().lean()).map((n) => n.recipientGithubId).sort()).toEqual([2, 2]);
  });

  it("keeps bot activity that isn't an echo (e.g. a dependency bot)", async () => {
    expect(
      await recordActivity({
        projectId: project.id,
        kind: "pull_opened",
        actor: bot,
        subject: { ...subject, type: "pull", key: "pull:5" },
      }),
    ).not.toBeNull();
  });
});

describe("activity from workspace writes", () => {
  it("records opening, assigning, commenting and closing, and tells the right people", async () => {
    const id = await createIssue(admin, gh, project.id, { repoId: web.id, title: "Fix it", body: "Thoughts @dev1?" });
    await setAssignees(admin, gh, project.id, id, ["Dev1"]);
    await addComment(dev, gh, project.id, id, "On it");
    await moveIssue(dev, gh, project.id, id, "done");

    const feed = await listProjectActivity(admin, project.id);
    expect(feed.map((a) => a.kind)).toEqual(["issue_closed", "issue_commented", "issue_assigned", "issue_opened"]);
    expect(feed[0]).toMatchObject({
      actor: { login: "Dev1" },
      href: `/projects/${project.slug}/issues/${id}`,
      subject: { repoName: "web", number: 1 },
    });

    const devNotes = await listNotifications(dev);
    expect(devNotes.map((n) => n.reason)).toEqual(["assigned", "mentioned"]);
    // The author (boss, as GitHub's issue author is the app here) is told about the comment by dev; dev never hears about their own actions.
    const bossNotes = await listNotifications(admin);
    expect(bossNotes.every((n) => n.activity.actor?.login === "Dev1")).toBe(true);
  });

  it("records wiki pages", async () => {
    const pageId = await createPage(dev, project.id, { title: "Runbook" });
    const [item] = await listProjectActivity(admin, project.id);
    expect(item).toMatchObject({
      kind: "wiki_created",
      href: `/projects/${project.slug}/wiki/${pageId}`,
      subject: { title: "Runbook" },
    });
  });
});

describe("activity from GitHub webhooks", () => {
  const SECRET = "s";
  const repository = {
    id: 100,
    name: "web",
    full_name: "acme/web",
    html_url: "https://github.com/acme/web",
    owner: { login: "acme" },
  };
  let seq = 0;
  async function deliver(event: string, payload: object) {
    const rawBody = JSON.stringify(payload);
    const deliveryId = `act-${++seq}`;
    await receiveWebhook({ deliveryId, event, signature: await sign(SECRET, rawBody), rawBody, secret: SECRET });
    return processDelivery(deliveryId, undefined, () => gh);
  }
  const human = { id: 1, login: "boss", type: "User" };

  it("records issues opened, assigned and commented on GitHub, with notifications", async () => {
    const assignees = [{ id: 2, login: "Dev1" }];
    await deliver("issues", { action: "opened", sender: human, repository, issue: ghIssue(50, 9, { body: "ping @dev1" }) });
    await deliver("issues", {
      action: "assigned",
      sender: human,
      assignee: assignees[0],
      repository,
      issue: ghIssue(50, 9, { assignees, updated_at: "2026-12-02T00:00:00Z" }),
    });
    await deliver("issue_comment", {
      action: "created",
      sender: { id: 3, login: "outsider", type: "User" },
      repository,
      issue: ghIssue(50, 9, { assignees, updated_at: "2026-12-03T00:00:00Z" }),
      comment: ghComment(500, 9, { body: "Looks good", user: { id: 3, login: "outsider" } }),
    });
    await deliver("issues", {
      action: "edited",
      sender: human,
      repository,
      issue: ghIssue(50, 9, { assignees, title: "New", updated_at: "2026-12-04T00:00:00Z" }),
    });

    const feed = await listProjectActivity(admin, project.id);
    expect(feed.map((a) => a.kind)).toEqual(["issue_commented", "issue_assigned", "issue_opened"]);
    expect(feed[0].subject.id).toBeTruthy();
    expect((await listNotifications(dev)).map((n) => n.reason)).toEqual(["commented", "assigned", "mentioned"]);
    expect((await listNotifications(admin)).map((n) => n.reason)).toEqual(["commented"]);
  });

  it("drops the bot's echo of a comment written here", async () => {
    const id = await createIssue(admin, gh, project.id, { repoId: web.id, title: "Echo" });
    await addComment(dev, gh, project.id, id, "From the workspace");
    const issue = gh.issues.get("acme/web")![0];
    await deliver("issue_comment", {
      action: "created",
      sender: { id: 999, login: "workspace[bot]", type: "Bot" },
      repository,
      issue,
      comment: ghComment(900, issue.number, { body: "From the workspace", user: { id: 999, login: "workspace[bot]" } }),
    });
    expect((await listProjectActivity(admin, project.id)).filter((a) => a.kind === "issue_commented")).toHaveLength(1);
  });
});

describe("reading notifications", () => {
  beforeEach(async () => {
    for (const key of ["issue:1", "issue:2", "issue:3"]) {
      await recordActivity({
        projectId: project.id,
        kind: "issue_assigned",
        actor: person(admin),
        subject: { ...subject, key },
        notify: [{ githubId: 2, reason: "assigned" }],
      });
    }
  });

  it("counts, lists unread and marks read, only for the recipient", async () => {
    expect(await countUnreadNotifications(dev)).toBe(3);
    expect(await countUnreadNotifications(admin)).toBe(0);
    const [first] = await listNotifications(dev);
    expect(await markNotificationsRead(admin, [first.id])).toBe(0);
    expect(await markNotificationsRead(dev, [first.id, "junk"])).toBe(1);
    expect(await listNotifications(dev, { unreadOnly: true })).toHaveLength(2);
    expect(await markNotificationsRead(dev, "all")).toBe(2);
    expect(await countUnreadNotifications(dev)).toBe(0);
  });

  it("opening one marks it read and returns its link; someone else's is refused", async () => {
    const [first] = await listNotifications(dev);
    expect(await openNotification(admin, first.id)).toBeNull();
    expect(await openNotification(dev, "nope")).toBeNull();
    expect(await openNotification(dev, first.id)).toBe("/notifications");
    expect(await countUnreadNotifications(dev)).toBe(2);
  });

  it("leaves archived projects out of the workspace feed", async () => {
    expect(await listRecentActivity(dev)).toHaveLength(3);
    await setProjectArchived(admin, project.id, true);
    expect(await listRecentActivity(dev)).toHaveLength(0);
    await expect(listNotifications({ ...dev, isActive: false })).rejects.toMatchObject({ status: 403 });
  });
});
