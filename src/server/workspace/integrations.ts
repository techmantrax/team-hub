import { isBypassAllowed, isDemoAllowed } from "@/server/auth/bypass-rule";
import { getEnv } from "@/server/config/env";
import { AppError } from "@/server/http/errors";
import type { Person } from "@/server/people/people.service";

/**
 * What is configured, for the admin Integrations page. Only says whether a setting
 * is present, never its value.
 */
export type IntegrationStatus = {
  github: { app: boolean; missing: string[]; org: string | null; webhooks: boolean; signIn: boolean; demo: boolean };
  storage: { driver: "blob" | "local" | "missing" };
  jobs: { mode: "inngest-cloud" | "inngest-dev" | "inline" };
  auth: { bypass: boolean };
  environment: string;
};

export function getIntegrationStatus(actor: Person): IntegrationStatus {
  if (!actor.isActive || actor.role !== "admin") throw new AppError(404, "NOT_FOUND", "Page not found.");
  const env = getEnv();
  const missing = [
    !env.GITHUB_APP_ID && "GITHUB_APP_ID",
    !env.GITHUB_APP_PRIVATE_KEY && "GITHUB_APP_PRIVATE_KEY",
    !env.GITHUB_ORG && "GITHUB_ORG",
  ].filter((name): name is string => Boolean(name));

  return {
    github: {
      app: missing.length === 0,
      missing,
      org: env.GITHUB_ORG ?? null,
      webhooks: Boolean(env.GITHUB_WEBHOOK_SECRET),
      signIn: Boolean(env.GITHUB_APP_CLIENT_ID && env.GITHUB_APP_CLIENT_SECRET),
      // Demo GitHub only stands in while the real app isn't configured.
      demo: missing.length > 0 && isDemoAllowed({ DEMO_MODE: env.DEMO_MODE, VERCEL_ENV: env.VERCEL_ENV }),
    },
    storage: { driver: env.BLOB_READ_WRITE_TOKEN ? "blob" : env.VERCEL_ENV ? "missing" : "local" },
    jobs: { mode: env.INNGEST_EVENT_KEY ? "inngest-cloud" : env.INNGEST_DEV ? "inngest-dev" : "inline" },
    auth: { bypass: isBypassAllowed({ DEV_AUTH_BYPASS: env.DEV_AUTH_BYPASS, VERCEL_ENV: env.VERCEL_ENV }) },
    environment: env.VERCEL_ENV ?? "local",
  };
}
