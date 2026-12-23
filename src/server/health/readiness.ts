import { pingDb } from "@/server/db/mongo";
import { AppError, errorResponse } from "@/server/http/errors";
import { requestLogger } from "@/server/log/logger";

export async function checkReadiness(requestId: string, ping: () => Promise<void> = pingDb): Promise<Response> {
  try {
    await ping();
    return Response.json(
      { status: "ok", checks: { mongodb: "ok" } },
      { headers: { "cache-control": "no-store", "x-request-id": requestId } },
    );
  } catch (error) {
    requestLogger(requestId).error({ event: "readiness_failed", err: error }, "mongodb ping failed");
    return errorResponse(new AppError(503, "NOT_READY", "Database is not reachable."), requestId);
  }
}
