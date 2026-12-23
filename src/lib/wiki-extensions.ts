import type { JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

/**
 * The one editor configuration, shared by the browser editor and the server's content check,
 * so a page can only contain what the editor can produce.
 */
export const LINK_PROTOCOLS = ["http", "https", "mailto"];

export const wikiExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: {
      openOnClick: false,
      autolink: true,
      protocols: LINK_PROTOCOLS,
      isAllowedUri: (url) => /^(https?:|mailto:)/i.test(url),
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    },
  }),
];

export type WikiContent = JSONContent & { type: "doc" };

export const EMPTY_PAGE: WikiContent = { type: "doc", content: [{ type: "paragraph" }] };
