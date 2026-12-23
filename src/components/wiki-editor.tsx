"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { holdLockAction, releaseLockAction, savePageAction } from "@/app/projects/wiki-actions";
import { FormMessage, buttonClass, inputClass, primaryButtonClass } from "@/components/ui";
import { wikiExtensions, type WikiContent } from "@/lib/wiki-extensions";

type Props = {
  projectId: string;
  pageId: string;
  slug: string;
  title: string;
  content: WikiContent;
  baseVersion: number;
};

const HEARTBEAT_MS = 60_000;

/**
 * Edits one page while holding its lock: takes the lock on open, renews it every minute,
 * and releases it on Cancel, after Save, or when the tab closes.
 */
export function WikiEditor({ projectId, pageId, slug, title: initialTitle, content, baseVersion }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [lockError, setLockError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const saved = useRef(false);
  const lockToken = useRef<string | null>(null);

  const editor = useEditor({
    extensions: wikiExtensions,
    content,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "wiki-content min-h-[24rem] rounded border border-zinc-300 bg-white px-4 py-3 focus:outline-none" },
    },
  });

  useEffect(() => {
    let stopped = false;
    const hold = async () => {
      const result = await holdLockAction(projectId, pageId);
      if (stopped) return;
      if (result.error || !result.token) {
        setLockError(result.error ?? "Could not get edit access.");
        setLocked(false);
      } else {
        lockToken.current = result.token;
        setLockError(null);
        setLocked(true);
      }
    };
    void hold();
    const timer = setInterval(hold, HEARTBEAT_MS);
    const release = () => {
      if (!saved.current) {
        navigator.sendBeacon(
          "/api/wiki/release",
          new Blob([JSON.stringify({ projectId, pageId })], { type: "application/json" }),
        );
      }
    };
    window.addEventListener("pagehide", release);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [projectId, pageId]);

  async function save() {
    if (!editor) return;
    setSaving(true);
    setMessage({});
    // Sent as a string: ProseMirror attrs are prototype-less objects that server actions can't carry as data.
    const result = await savePageAction({ projectId, pageId, title, content: JSON.stringify(editor.getJSON()), baseVersion });
    setSaving(false);
    if (result.error) {
      setMessage({ error: result.error });
      return;
    }
    saved.current = true;
    if (lockToken.current) await releaseLockAction(projectId, pageId, lockToken.current);
    router.push(`/projects/${slug}/wiki/${pageId}`);
    router.refresh();
  }

  async function cancel() {
    saved.current = true;
    if (lockToken.current) await releaseLockAction(projectId, pageId, lockToken.current);
    router.push(`/projects/${slug}/wiki/${pageId}`);
  }

  if (lockError) {
    return (
      <div className="space-y-3">
        <p role="alert" className="rounded border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-800">
          {lockError}
        </p>
        <button type="button" className={buttonClass} onClick={() => router.push(`/projects/${slug}/wiki/${pageId}`)}>
          Back to the page
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={150}
        aria-label="Page title"
        className={`${inputClass} text-lg font-semibold`}
      />
      {editor ? <Toolbar editor={editor} /> : null}
      <EditorContent editor={editor} />
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={!locked || saving || !editor} className={primaryButtonClass}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={cancel} disabled={saving} className={buttonClass}>
          Cancel
        </button>
        {!locked ? <span className="text-sm text-zinc-500">Getting edit access…</span> : null}
        <FormMessage error={message.error} success={message.success} />
      </div>
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      code: e.isActive("codeBlock"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
    }),
  });

  const button = (label: string, active: boolean, run: () => void) => (
    <button
      key={label}
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      aria-pressed={active}
      className={`rounded px-2 py-1 text-sm ${active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
    >
      {label}
    </button>
  );

  const setLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link (https://…)", previous ?? "https://");
    if (url === null) return;
    if (url.trim() === "") editor.chain().focus().unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  return (
    <div className="flex flex-wrap gap-1 rounded border border-zinc-200 bg-zinc-50 p-1">
      {button("Bold", state.bold, () => editor.chain().focus().toggleBold().run())}
      {button("Italic", state.italic, () => editor.chain().focus().toggleItalic().run())}
      {button("Heading", state.h2, () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
      {button("Subheading", state.h3, () => editor.chain().focus().toggleHeading({ level: 3 }).run())}
      {button("Bullets", state.bullet, () => editor.chain().focus().toggleBulletList().run())}
      {button("Numbers", state.ordered, () => editor.chain().focus().toggleOrderedList().run())}
      {button("Quote", state.quote, () => editor.chain().focus().toggleBlockquote().run())}
      {button("Code", state.code, () => editor.chain().focus().toggleCodeBlock().run())}
      {button("Link", state.link, setLink)}
    </div>
  );
}
