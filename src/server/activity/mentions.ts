/**
 * GitHub usernames @mentioned in Markdown, lower-cased, at most 20. Code blocks, inline
 * code and email addresses don't count, as on GitHub.
 */
export function mentionsIn(text: string | null | undefined): string[] {
  if (!text) return [];
  const prose = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
  const found = new Set<string>();
  const pattern = /(^|[^\w@./-])@([a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38})(?![\w-])/gi;
  for (const match of prose.matchAll(pattern)) {
    found.add(match[2].toLowerCase());
    if (found.size >= 20) break;
  }
  return [...found];
}
