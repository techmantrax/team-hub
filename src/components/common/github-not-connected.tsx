import { Notice } from "@/components/common/notice";

export function GitHubNotConnected({ missing }: { missing: string[] }) {
  return (
    <Notice>
      GitHub is not connected yet. Set{" "}
      {missing.map((m, i) => (
        <span key={m}>
          {i > 0 ? ", " : null}
          <code className="font-mono text-xs text-foreground">{m}</code>
        </span>
      ))}{" "}
      to sync from GitHub (see <code className="font-mono text-xs">docs/github-app-setup.md</code>).
    </Notice>
  );
}
