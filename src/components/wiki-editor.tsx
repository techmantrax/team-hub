"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { Bold, Code, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { holdLockAction, releaseLockAction, savePageAction } from "@/actions/wiki";
import { ErrorState, FormMessage, buttonClass, primaryButtonClass } from "@/components/common";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { wikiExtensions, type WikiContent } from "@/lib/wiki-extensions";
import { cn } from "@/lib/utils";

type Props = { projectId: string; pageId: string; slug: string; title: string; content: WikiContent; baseVersion: number };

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
      attributes: {
        class: "wiki-content min-h-[24rem] rounded-b-lg border border-t-0 bg-background px-5 py-4 focus:outline-none",
      },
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
        <ErrorState title="You can't edit this page right now">{lockError}</ErrorState>
        <button type="button" className={buttonClass} onClick={() => router.push(`/projects/${slug}/wiki/${pageId}`)}>
          Back to the page
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={150}
        aria-label="Page title"
        placeholder="Untitled"
        className="w-full bg-transparent text-3xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground/50"
      />
      <div>
        {editor ? <Toolbar editor={editor} /> : null}
        <EditorContent editor={editor} />
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={!locked || saving || !editor} className={primaryButtonClass}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={cancel} disabled={saving} className={buttonClass}>
          Cancel
        </button>
        {!locked ? <span className="text-sm text-muted-foreground">Getting edit access…</span> : null}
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

  const button = (label: string, Icon: LucideIcon, active: boolean, run: () => void) => (
    <Tooltip key={label}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={run}
          aria-pressed={active}
          aria-label={label}
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-md transition-colors [&_svg]:size-4",
            active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
        >
          <Icon aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );

  const setLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link (https://…)", previous ?? "https://");
    if (url === null) return;
    if (url.trim() === "") editor.chain().focus().unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-0.5 rounded-t-lg border bg-surface p-1"
    >
      {button("Bold", Bold, state.bold, () => editor.chain().focus().toggleBold().run())}
      {button("Italic", Italic, state.italic, () => editor.chain().focus().toggleItalic().run())}
      <span aria-hidden className="mx-1 h-4 w-px bg-border" />
      {button("Heading", Heading2, state.h2, () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
      {button("Subheading", Heading3, state.h3, () => editor.chain().focus().toggleHeading({ level: 3 }).run())}
      <span aria-hidden className="mx-1 h-4 w-px bg-border" />
      {button("Bulleted list", List, state.bullet, () => editor.chain().focus().toggleBulletList().run())}
      {button("Numbered list", ListOrdered, state.ordered, () => editor.chain().focus().toggleOrderedList().run())}
      {button("Quote", Quote, state.quote, () => editor.chain().focus().toggleBlockquote().run())}
      {button("Code block", Code, state.code, () => editor.chain().focus().toggleCodeBlock().run())}
      {button("Link", Link2, state.link, setLink)}
    </div>
  );
}
