"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { wikiExtensions, type WikiContent } from "@/lib/wiki-extensions";

/** Read-only rendering of a page, using the same schema as the editor. */
export function WikiViewer({ content }: { content: WikiContent }) {
  const editor = useEditor({ extensions: wikiExtensions, content, editable: false, immediatelyRender: false });
  return <EditorContent editor={editor} className="wiki-content" />;
}
