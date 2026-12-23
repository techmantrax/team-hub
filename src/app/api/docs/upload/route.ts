import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCurrentPerson } from "@/server/auth/current-user";
import { getEnv } from "@/server/config/env";
import { checkUploadRequest } from "@/server/docs/documents.service";
import { ALLOWED_TYPES, MAX_FILE_BYTES } from "@/server/docs/file-rules";
import { AppError, errorResponse } from "@/server/http/errors";
import { newRequestId, requestLogger } from "@/server/log/logger";
import { getProjectModel } from "@/server/projects/project.model";

/**
 * Vercel Blob client uploads: hands the browser a short-lived token for ONE path inside
 * one project, after checking who is asking. Vercel also calls this route when an upload
 * completes; handleUpload verifies that call's signature itself.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId(request.headers);
  const token = getEnv().BLOB_READ_WRITE_TOKEN;
  if (!token) return errorResponse(new AppError(503, "BLOB_NOT_CONFIGURED", "BLOB_READ_WRITE_TOKEN is not set."), requestId);

  try {
    const body = (await request.json()) as HandleUploadBody;
    const result = await handleUpload({
      token,
      request,
      body,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const person = await getCurrentPerson();
        if (!person) throw new AppError(401, "UNAUTHENTICATED", "Sign in first.");
        if (!person.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");
        const { projectId } = JSON.parse(clientPayload ?? "{}") as { projectId?: string };
        if (!projectId || !(await (await getProjectModel()).exists({ _id: projectId, archivedAt: null }))) {
          throw new AppError(404, "NOT_FOUND", "Project not found.");
        }
        checkUploadRequest(projectId, pathname, null);
        return {
          allowedContentTypes: Object.keys(ALLOWED_TYPES),
          maximumSizeInBytes: MAX_FILE_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
          tokenPayload: JSON.stringify({ personId: person.id, projectId }),
        };
      },
      onUploadCompleted: async () => {
        // The browser records the version itself (this callback can't reach localhost).
      },
    });
    return Response.json(result);
  } catch (error) {
    requestLogger(requestId).warn({ event: "upload_token_refused", err: error }, "upload token refused");
    return errorResponse(error instanceof AppError ? error : new AppError(400, "UPLOAD_REFUSED", "Upload was refused."), requestId);
  }
}
