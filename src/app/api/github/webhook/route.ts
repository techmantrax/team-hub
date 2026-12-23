import { getEnv } from "@/server/config/env";
import { AppError, errorResponse } from "@/server/http/errors";
import { EVENTS } from "@/server/jobs/client";
import { dispatch } from "@/server/jobs/dispatch";
import { newRequestId, requestLogger } from "@/server/log/logger";
import { receiveWebhook } from "@/server/sync/webhooks";

/**
 * GitHub App webhook. Verifies the signature, stores the delivery, queues it and
 * answers right away (GitHub gives up after 10 seconds).
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId(request.headers);
  const log = requestLogger(requestId);
  const secret = getEnv().GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    return errorResponse(new AppError(503, "WEBHOOK_NOT_CONFIGURED", "GITHUB_WEBHOOK_SECRET is not set."), requestId);
  }

  try {
    const result = await receiveWebhook({
      deliveryId: request.headers.get("x-github-delivery"),
      event: request.headers.get("x-github-event"),
      signature: request.headers.get("x-hub-signature-256"),
      rawBody: await request.text(),
      secret,
    });

    if (result.outcome === "rejected") {
      log.warn({ event: "webhook_rejected", code: result.code }, "webhook rejected");
      return errorResponse(new AppError(result.status, result.code, result.message), requestId);
    }
    if (result.outcome === "accepted" || result.needsProcessing) {
      await dispatch({ name: EVENTS.githubWebhook, data: { deliveryId: result.deliveryId } });
    }
    return Response.json({ status: result.outcome, delivery_id: result.deliveryId }, { status: 202 });
  } catch (error) {
    log.error({ event: "webhook_receive_failed", err: error }, "webhook receive failed");
    return errorResponse(error, requestId);
  }
}
