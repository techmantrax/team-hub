import pino from "pino";

/**
 * Structured JSON logs on stdout (Vercel collects them).
 * Never log tokens, keys, cookies or email addresses: they are redacted here as a safety net,
 * but callers should not pass them in the first place.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "team-hub" },
  messageKey: "message",
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  redact: {
    paths: [
      "accessToken",
      "refreshToken",
      "token",
      "privateKey",
      "email",
      "*.accessToken",
      "*.refreshToken",
      "*.token",
      "*.privateKey",
      "*.email",
      "headers.authorization",
      "headers.cookie",
    ],
    censor: "[redacted]",
  },
});

export type Logger = typeof logger;

export function requestLogger(requestId: string): Logger {
  return logger.child({ request_id: requestId });
}

export function newRequestId(headers?: Headers): string {
  return headers?.get("x-request-id") ?? headers?.get("x-vercel-id") ?? crypto.randomUUID();
}
