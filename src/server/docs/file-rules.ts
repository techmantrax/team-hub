/**
 * What may be uploaded, and how files are named and served. Shared by the browser
 * (early feedback) and the server (the real check).
 */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const ALLOWED_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "Word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.ms-excel": "Excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "application/vnd.ms-powerpoint": "PowerPoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint",
  "application/vnd.oasis.opendocument.text": "OpenDocument",
  "application/vnd.oasis.opendocument.spreadsheet": "OpenDocument",
  "application/vnd.oasis.opendocument.presentation": "OpenDocument",
  "text/plain": "Text",
  "text/markdown": "Markdown",
  "text/csv": "CSV",
  "image/png": "Image",
  "image/jpeg": "Image",
  "image/gif": "Image",
  "image/webp": "Image",
  "application/zip": "Zip",
};

/** Shown inline in the browser. Everything else (including SVG and HTML, which can run script) downloads. */
const INLINE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain"]);

export function normaliseContentType(type: string | null | undefined): string {
  return (type ?? "").split(";")[0].trim().toLowerCase();
}

export function isAllowedType(type: string | null | undefined): boolean {
  return normaliseContentType(type) in ALLOWED_TYPES;
}

export function canPreviewInline(type: string): boolean {
  return INLINE_TYPES.has(normaliseContentType(type));
}

/** Keeps letters, digits, dot, dash and underscore; never empty; at most 120 characters. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\w.\-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "")
    .slice(-120);
  return cleaned || "file";
}

/** Storage key for one uploaded version. Project-scoped so the server can check it. */
export function storagePathFor(projectId: string, uploadId: string, fileName: string): string {
  return `projects/${projectId}/docs/${uploadId}/${safeFileName(fileName)}`;
}

const PATH_PATTERN = /^projects\/([a-f0-9]{24})\/docs\/([A-Za-z0-9-]{8,64})\/([\w.\-]{1,120})$/;

export function parseStoragePath(pathname: string): { projectId: string; uploadId: string; fileName: string } | null {
  const match = PATH_PATTERN.exec(pathname);
  return match ? { projectId: match[1], uploadId: match[2], fileName: match[3] } : null;
}

/** Content-Disposition value that is safe for any file name. */
export function contentDisposition(kind: "inline" | "attachment", fileName: string): string {
  const ascii = safeFileName(fileName).replace(/"/g, "");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
