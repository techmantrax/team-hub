import { Inngest } from "inngest";

export const inngest = new Inngest({ id: "team-hub" });

export const EVENTS = {
  repoImport: "teamhub/repo.import",
  githubWebhook: "teamhub/github.webhook",
} as const;

export type JobEvent =
  | { name: typeof EVENTS.repoImport; data: { repoId: string; since?: string | null; actor?: string } }
  | { name: typeof EVENTS.githubWebhook; data: { deliveryId: string } };
