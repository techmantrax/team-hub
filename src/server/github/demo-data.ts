import type { GhRepo, GhTeam, GhUser } from "@/server/github/gateway";

/**
 * Sample GitHub data for demo mode (DEMO_MODE=true, never on production).
 * Everything here is made up and is labelled "Demo data" in the UI.
 * IDs sit in ranges real GitHub data in this app won't use with demo mode on.
 */

export const DEMO_ORG = "mantra-demo";

export const DEMO_MEMBERS: GhUser[] = [
  { id: 880001, login: "asha-rao", avatarUrl: null },
  { id: 880002, login: "ravi-kumar", avatarUrl: null },
  { id: 880003, login: "meera-s", avatarUrl: null },
  { id: 880004, login: "farhan-ali", avatarUrl: null },
];

export const DEMO_NAMES: Record<string, string> = {
  "asha-rao": "Asha Rao",
  "ravi-kumar": "Ravi Kumar",
  "meera-s": "Meera Srinivasan",
  "farhan-ali": "Farhan Ali",
};

export const DEMO_TEAMS: GhTeam[] = [
  { id: 770001, slug: "web", name: "Web", memberIds: [880001, 880002] },
  { id: 770002, slug: "data", name: "Data", memberIds: [880003, 880004] },
];

const repo = (id: number, name: string): GhRepo => ({
  id,
  owner: DEMO_ORG,
  name,
  fullName: `${DEMO_ORG}/${name}`,
  isPrivate: true,
  htmlUrl: `https://github.com/${DEMO_ORG}/${name}`,
  defaultBranch: "main",
});

export const DEMO_REPOS: GhRepo[] = [
  repo(990001, "website"),
  repo(990002, "website-api"),
  repo(990003, "data-pipelines"),
  repo(990004, "mobile-app"),
];

/** "me" stands for the person signed in through the dev bypass, so Overview has something assigned to you. */
export type DemoPerson = keyof typeof DEMO_NAMES | "me";

export type DemoIssueSeed = {
  number: number;
  title: string;
  body: string;
  status: "todo" | "in_progress" | "review" | "done";
  labels: string[];
  assignees: DemoPerson[];
  author: DemoPerson;
  /** Days before the demo's reference date. */
  daysAgo: number;
  comments: Array<{ author: DemoPerson; body: string; daysAgo: number }>;
};

export const DEMO_LABEL_COLOURS: Record<string, string> = {
  bug: "d73a4a",
  feature: "a2eeef",
  task: "c5def5",
  design: "bfd4f2",
  security: "5319e7",
  docs: "0075ca",
  performance: "fbca04",
  accessibility: "7057ff",
  data: "0e8a16",
};

const steps = (lines: string[]) => lines.join("\n");

export const DEMO_ISSUES: Record<string, DemoIssueSeed[]> = {
  website: [
    {
      number: 41,
      title: "Sign-up form loses what was typed on back navigation",
      body: steps([
        "Steps:",
        "1. Fill the sign-up form",
        "2. Open the privacy page",
        "3. Press back",
        "",
        "Expected: the fields keep their values.",
      ]),
      status: "in_progress",
      labels: ["bug"],
      assignees: ["me"],
      author: "asha-rao",
      daysAgo: 1,
      comments: [{ author: "asha-rao", body: "Happens on Safari too.", daysAgo: 1 }],
    },
    {
      number: 44,
      title: "Rate-limit the contact form",
      body: "Spam spiked last week. Limit to 5 submissions per IP per hour and show a friendly message.",
      status: "todo",
      labels: ["security"],
      assignees: ["me"],
      author: "ravi-kumar",
      daysAgo: 2,
      comments: [],
    },
    {
      number: 47,
      title: "Footer links fail contrast in dark theme",
      body: "Contrast ratio is 3.1:1, needs 4.5:1.",
      status: "todo",
      labels: ["design", "accessibility"],
      assignees: ["ravi-kumar"],
      author: "meera-s",
      daysAgo: 3,
      comments: [{ author: "ravi-kumar", body: "Will pick this up after the pricing copy.", daysAgo: 2 }],
    },
    {
      number: 38,
      title: "Move pricing copy into the CMS",
      body: "Marketing wants to edit prices without a deploy.",
      status: "todo",
      labels: ["task"],
      assignees: [],
      author: "asha-rao",
      daysAgo: 6,
      comments: [],
    },
    {
      number: 35,
      title: "Lazy-load images below the fold",
      body: "Largest Contentful Paint is 3.8s on mobile.",
      status: "review",
      labels: ["performance"],
      assignees: ["asha-rao"],
      author: "asha-rao",
      daysAgo: 1,
      comments: [{ author: "me", body: "Looks good on the preview. One nit on the placeholder size.", daysAgo: 0 }],
    },
    {
      number: 30,
      title: "Add a school search page",
      body: "Search by name, district or UDISE code.",
      status: "todo",
      labels: ["feature"],
      assignees: ["asha-rao", "me"],
      author: "me",
      daysAgo: 8,
      comments: [],
    },
    {
      number: 27,
      title: "Cookie banner covers the Submit button on small phones",
      body: "iPhone SE width.",
      status: "done",
      labels: ["bug"],
      assignees: ["ravi-kumar"],
      author: "meera-s",
      daysAgo: 4,
      comments: [],
    },
  ],
  "website-api": [
    {
      number: 12,
      title: "Return 409 when the email is already registered",
      body: "Today it returns 500 and the form shows a generic error.",
      status: "review",
      labels: ["bug"],
      assignees: ["ravi-kumar"],
      author: "asha-rao",
      daysAgo: 1,
      comments: [{ author: "asha-rao", body: "Please add a test for the duplicate case.", daysAgo: 1 }],
    },
    {
      number: 15,
      title: "Health check reports ready before the database is reachable",
      body: "/health/ready returns 200 during the first seconds after a deploy.",
      status: "done",
      labels: ["bug"],
      assignees: ["me"],
      author: "ravi-kumar",
      daysAgo: 3,
      comments: [],
    },
    {
      number: 18,
      title: "Document the public API with OpenAPI",
      body: "Generate the spec from the zod schemas.",
      status: "todo",
      labels: ["docs"],
      assignees: [],
      author: "ravi-kumar",
      daysAgo: 9,
      comments: [],
    },
    {
      number: 21,
      title: "Move sessions to the shared Redis",
      body: "Needed before we run more than one instance.",
      status: "in_progress",
      labels: ["task"],
      assignees: ["ravi-kumar"],
      author: "me",
      daysAgo: 2,
      comments: [],
    },
  ],
  "data-pipelines": [
    {
      number: 3,
      title: "Nightly load misses late-arriving rows",
      body: "Rows that land after 01:30 IST are skipped until the next night.",
      status: "in_progress",
      labels: ["bug", "data"],
      assignees: ["meera-s", "me"],
      author: "farhan-ali",
      daysAgo: 1,
      comments: [{ author: "meera-s", body: "Switching to a watermark on updated_at.", daysAgo: 1 }],
    },
    {
      number: 5,
      title: "Document the warehouse naming rules",
      body: "Tables, columns, and how we name snapshots.",
      status: "review",
      labels: ["docs"],
      assignees: ["me"],
      author: "meera-s",
      daysAgo: 4,
      comments: [],
    },
    {
      number: 7,
      title: "Alert when a pipeline run takes twice as long as usual",
      body: "Post to the data channel.",
      status: "todo",
      labels: ["feature"],
      assignees: ["farhan-ali"],
      author: "farhan-ali",
      daysAgo: 5,
      comments: [],
    },
    {
      number: 9,
      title: "Backfill district codes for 2025 assessments",
      body: "About 3,000 rows have an empty district code.",
      status: "todo",
      labels: ["data", "task"],
      assignees: ["meera-s"],
      author: "meera-s",
      daysAgo: 7,
      comments: [],
    },
    {
      number: 2,
      title: "Retry failed API pulls with backoff",
      body: "The source API returns 429 at peak times.",
      status: "done",
      labels: ["task"],
      assignees: ["farhan-ali"],
      author: "farhan-ali",
      daysAgo: 6,
      comments: [],
    },
  ],
  "mobile-app": [
    {
      number: 4,
      title: "Offline mode for the attendance screen",
      body: "Field staff often have no signal.",
      status: "todo",
      labels: ["feature"],
      assignees: [],
      author: "asha-rao",
      daysAgo: 10,
      comments: [],
    },
    {
      number: 6,
      title: "App crashes when the camera permission is denied",
      body: "Android 14.",
      status: "in_progress",
      labels: ["bug"],
      assignees: ["farhan-ali"],
      author: "meera-s",
      daysAgo: 2,
      comments: [],
    },
  ],
};
