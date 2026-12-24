import { z } from "zod";

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== "" ? value.trim() : undefined));

const envSchema = z.object({
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default("team_hub"),

  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  BETTER_AUTH_URL: z.url(),

  GITHUB_APP_CLIENT_ID: optionalText,
  GITHUB_APP_CLIENT_SECRET: optionalText,
  GITHUB_APP_ID: optionalText,
  GITHUB_APP_PRIVATE_KEY: optionalText.transform((value) => value?.replace(/\\n/g, "\n")),
  GITHUB_ORG: optionalText,
  GITHUB_WEBHOOK_SECRET: optionalText,

  BLOB_READ_WRITE_TOKEN: optionalText,

  INNGEST_EVENT_KEY: optionalText,
  INNGEST_SIGNING_KEY: optionalText,
  INNGEST_DEV: optionalText,

  BOOTSTRAP_ADMIN_LOGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((login) => login.trim().toLowerCase())
        .filter(Boolean),
    ),

  DEV_AUTH_BYPASS: z
    .enum(["true", "false", ""])
    .optional()
    .transform((value) => value === "true"),
  DEV_AUTH_BYPASS_LOGIN: z.string().trim().min(1).default("dev-admin"),
  DEMO_MODE: z
    .enum(["true", "false", ""])
    .optional()
    .transform((value) => value === "true"),
  VERCEL_ENV: optionalText,

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/**
 * Reads and validates environment variables on first use, not at import time,
 * so `next build` works without secrets. Error messages list variable names only, never values.
 */
export function getEnv(): Env {
  if (!cached) {
    const result = envSchema.safeParse(process.env);
    if (!result.success) {
      const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
      throw new Error(`Invalid environment configuration -> ${problems.join("; ")}`);
    }
    cached = result.data;
  }
  return cached;
}

export function resetEnvCacheForTests(): void {
  cached = undefined;
}
