import { getCurrentPerson } from "@/server/auth/current-user";
import { checkUploadRequest } from "@/server/docs/documents.service";
import { normaliseContentType } from "@/server/docs/file-rules";
import { getFileStorage } from "@/server/docs/storage";
import { AppError, errorResponse } from "@/server/http/errors";
import { newRequestId } from "@/server/log/logger";
import { getProjectModel } from "@/server/projects/project.model";

/** Local development only: the server stores the file in .data/uploads. Off whenever Vercel Blob is configured. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId(request.headers);
  try {
    const storage = getFileStorage();
    if (storage.kind !== "local" || !storage.write) {
      throw new AppError(404, "NOT_FOUND", "Not available.");
    }
    const person = await getCurrentPerson();
    if (!person) throw new AppError(401, "UNAUTHENTICATED", "Sign in first.");
    if (!person.isActive) throw new AppError(403, "FORBIDDEN", "Your account is not active.");

    const form = await request.formData();
    const projectId = String(form.get("projectId") ?? "");
    const pathname = String(form.get("pathname") ?? "");
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError(400, "NO_FILE", "Choose a file.", "file");
    if (!(await (await getProjectModel()).exists({ _id: projectId, archivedAt: null }))) {
      throw new AppError(404, "NOT_FOUND", "Project not found.");
    }
    checkUploadRequest(projectId, pathname, file.type, file.size);
    if (await storage.head(pathname)) throw new AppError(409, "EXISTS", "This upload already exists.");

    await storage.write(pathname, new Uint8Array(await file.arrayBuffer()), normaliseContentType(file.type));
    return Response.json({ pathname }, { status: 201 });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
