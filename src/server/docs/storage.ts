import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { get as blobGet, head as blobHead } from "@vercel/blob";
import { getEnv } from "@/server/config/env";

/**
 * Where document files live.
 * - "vercel-blob": private Vercel Blob store. The browser uploads straight to it with a short-lived token.
 * - "local": a folder on this machine (.data/uploads). For local work only; Vercel's disk is read-only.
 * Files are never public: every download goes through our access-checked route.
 */
export type StoredFile = { size: number; contentType: string };

export interface FileStorage {
  kind: "vercel-blob" | "local";
  head(pathname: string): Promise<StoredFile | null>;
  read(pathname: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number; contentType: string } | null>;
  /** Local only: the server receives the bytes itself. */
  write?(pathname: string, bytes: Uint8Array, contentType: string): Promise<void>;
}

const LOCAL_ROOT = path.join(process.cwd(), ".data", "uploads");

export function localPath(pathname: string): string {
  const resolved = path.resolve(LOCAL_ROOT, pathname);
  if (!resolved.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Path escapes the upload folder");
  return resolved;
}

export function createLocalStorage(): FileStorage {
  return {
    kind: "local",
    async head(pathname) {
      try {
        const info = await stat(localPath(pathname));
        const meta = await readMeta(pathname);
        return { size: info.size, contentType: meta?.contentType ?? "application/octet-stream" };
      } catch {
        return null;
      }
    },
    async read(pathname) {
      const file = await this.head(pathname);
      if (!file) return null;
      const stream = Readable.toWeb(createReadStream(localPath(pathname))) as ReadableStream<Uint8Array>;
      return { stream, ...file };
    },
    async write(pathname, bytes, contentType) {
      const target = localPath(pathname);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes);
      await writeFile(`${target}.meta.json`, JSON.stringify({ contentType }));
    },
  };
}

async function readMeta(pathname: string): Promise<{ contentType: string } | null> {
  try {
    return JSON.parse(await readFile(`${localPath(pathname)}.meta.json`, "utf8")) as { contentType: string };
  } catch {
    return null;
  }
}

export function createBlobStorage(token: string): FileStorage {
  return {
    kind: "vercel-blob",
    async head(pathname) {
      try {
        const info = await blobHead(pathname, { token });
        return { size: info.size, contentType: info.contentType };
      } catch {
        return null;
      }
    },
    async read(pathname) {
      const result = await blobGet(pathname, { access: "private", token });
      if (!result || result.statusCode !== 200) return null;
      return { stream: result.stream, size: result.blob.size, contentType: result.blob.contentType };
    },
  };
}

export function getFileStorage(): FileStorage {
  const env = getEnv();
  if (env.BLOB_READ_WRITE_TOKEN) return createBlobStorage(env.BLOB_READ_WRITE_TOKEN);
  if (env.VERCEL_ENV) {
    throw new Error("BLOB_READ_WRITE_TOKEN is required on Vercel (its disk is read-only)");
  }
  return createLocalStorage();
}

/** Test helper: remove the local upload folder. */
export async function clearLocalUploadsForTests(): Promise<void> {
  await rm(LOCAL_ROOT, { recursive: true, force: true });
}
