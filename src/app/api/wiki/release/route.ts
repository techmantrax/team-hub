import { getCurrentPerson } from "@/server/auth/current-user";
import { newRequestId } from "@/server/log/logger";
import { errorResponse, AppError } from "@/server/http/errors";
import { releaseLock } from "@/server/wiki/wiki.service";

/** The editor calls this with navigator.sendBeacon when the tab closes, so the lock frees at once. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId(request.headers);
  try {
    const person = await getCurrentPerson();
    if (!person) throw new AppError(401, "UNAUTHENTICATED", "Sign in first.");
    const { projectId, pageId, token } = (await request.json()) as { projectId?: string; pageId?: string; token?: string };
    await releaseLock(person, String(projectId ?? ""), String(pageId ?? ""), String(token ?? ""));
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
