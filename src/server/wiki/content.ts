import { getSchema } from "@tiptap/core";
import type { Schema as PmSchema } from "@tiptap/pm/model";
import { AppError } from "@/server/http/errors";
import { logger } from "@/server/log/logger";
import { wikiExtensions, type WikiContent } from "@/lib/wiki-extensions";

/** Pages larger than this are refused (about 250 printed pages of text). */
export const MAX_CONTENT_BYTES = 512 * 1024;

let schema: PmSchema | undefined;
function wikiSchema(): PmSchema {
  if (!schema) schema = getSchema(wikiExtensions);
  return schema;
}

/**
 * Accepts only content the editor itself could have produced: it must parse against the
 * editor's schema, stay under the size cap, and every link must be http(s) or mailto.
 */
export function validateContent(raw: unknown): WikiContent {
  let value = raw;
  if (typeof value === "string") {
    if (value.length > MAX_CONTENT_BYTES) throw tooLarge();
    try {
      value = JSON.parse(value);
    } catch {
      throw new AppError(400, "INVALID_CONTENT", "Page content is not valid.", "content");
    }
  }
  if (JSON.stringify(value ?? null).length > MAX_CONTENT_BYTES) throw tooLarge();
  if (!value || typeof value !== "object" || (value as { type?: unknown }).type !== "doc") {
    throw new AppError(400, "INVALID_CONTENT", "Page content is not valid.", "content");
  }
  try {
    wikiSchema().nodeFromJSON(value).check();
  } catch (error) {
    logger.warn({ event: "wiki_content_rejected", reason: error instanceof Error ? error.message : String(error) }, "wiki content rejected");
    throw new AppError(400, "INVALID_CONTENT", "Page content is not valid.", "content");
  }
  assertSafeLinks(value);
  return value as WikiContent;
}

function assertSafeLinks(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const { marks, content } = node as { marks?: Array<{ type?: string; attrs?: { href?: unknown } }>; content?: unknown[] };
  for (const mark of marks ?? []) {
    if (mark.type === "link" && !/^(https?:|mailto:)/i.test(String(mark.attrs?.href ?? ""))) {
      throw new AppError(400, "UNSAFE_LINK", "Links must start with http://, https:// or mailto:.", "content");
    }
  }
  for (const child of content ?? []) assertSafeLinks(child);
}

function tooLarge(): AppError {
  return new AppError(413, "PAGE_TOO_LARGE", "This page is too large. Split it into smaller pages.", "content");
}

/** Plain text of a page, e.g. for search later. */
export function plainText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { text, content } = node as { text?: string; content?: unknown[] };
  return (text ?? "") + (content ?? []).map(plainText).join(" ");
}

/** What search matches a page's body against: its plain text on one line, capped at 100,000 characters. */
export function wikiSearchText(content: unknown): string {
  return plainText(content).replace(/\s+/g, " ").trim().slice(0, 100_000);
}
