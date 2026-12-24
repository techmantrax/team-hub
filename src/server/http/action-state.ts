import { AppError } from "@/server/http/errors";
import { logger } from "@/server/log/logger";

/** What every form's server action returns to useActionState. */
export type ActionState = { error?: string; success?: string };

/**
 * Runs a server action body: known errors become a message for the form,
 * anything else is logged and shown as a generic message.
 * Framework control flow (redirect, notFound) is re-thrown untouched.
 */
export async function runAction(event: string, body: () => Promise<string | void>): Promise<ActionState> {
  try {
    const success = await body();
    return success ? { success } : {};
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    if (isFrameworkSignal(error)) throw error;
    logger.error({ event: `${event}_failed`, err: error }, `${event} failed`);
    return { error: "Something went wrong. Please try again." };
  }
}

function isFrameworkSignal(error: unknown): boolean {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String((error as { digest: unknown }).digest) : "";
  return digest.startsWith("NEXT_");
}
