import { getCurrentPerson } from "@/server/auth/current-user";
import { getEnv } from "@/server/config/env";
import { getVersionForDownload } from "@/server/docs/documents.service";
import { canPreviewInline, contentDisposition } from "@/server/docs/file-rules";
import { createBlobStorage, createLocalStorage } from "@/server/docs/storage";
import { AppError, errorResponse } from "@/server/http/errors";
import { newRequestId, requestLogger } from "@/server/log/logger";

/**
 * Download (or, for PDFs/images/text with ?inline=1, preview) one version.
 * Files are private: this route is the only way to read them.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/docs/versions/[versionId]">): Promise<Response> {
  const requestId = newRequestId(request.headers);
  try {
    const person = await getCurrentPerson();
    if (!person) throw new AppError(401, "UNAUTHENTICATED", "Sign in first.");
    const { versionId } = await params;
    const version = await getVersionForDownload(person, versionId);

    const token = getEnv().BLOB_READ_WRITE_TOKEN;
    const storage = version.storage === "local" ? createLocalStorage() : token ? createBlobStorage(token) : null;
    const file = storage ? await storage.read(version.storagePath) : null;
    if (!file) {
      requestLogger(requestId).error({ event: "document_file_missing", version_id: versionId }, "stored file missing");
      throw new AppError(404, "NOT_FOUND", "File not found.");
    }

    const inline = new URL(request.url).searchParams.get("inline") === "1" && canPreviewInline(version.contentType);
    return new Response(file.stream, {
      headers: {
        "Content-Type": inline ? version.contentType : "application/octet-stream",
        "Content-Length": String(file.size),
        "Content-Disposition": contentDisposition(inline ? "inline" : "attachment", version.fileName),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
