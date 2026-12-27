import { BookOpen, FileText, GitPullRequest, Kanban, ShieldCheck, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInButton } from "@/app/login/sign-in-button";
import { ErrorState } from "@/components/common/error-state";
import { IssueStatusIcon, type IssueColumn } from "@/components/issues/issue-status";
import { ThemeMenu } from "@/components/layout/theme-menu";
import { PRODUCT_MARK, PRODUCT_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: "Sign in" };

const MESSAGES: Record<string, string> = {
  NOT_ALLOWED: "Your GitHub account doesn't have access to this workspace yet. Ask a workspace admin to add you.",
  SIGN_IN_CHECK_FAILED: "We couldn't confirm your access with GitHub just now. Please try again in a moment.",
};

const FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: Kanban,
    title: "Boards that follow GitHub",
    text: "Move a card and the issue updates on GitHub; change it there and the card moves here.",
  },
  {
    icon: GitPullRequest,
    title: "Pull requests and checks",
    text: "See which issues have a PR, whether it's reviewed, and if CI passes.",
  },
  { icon: FileText, title: "Documents with history", text: "Every upload is a new version, with who changed what and when." },
  { icon: BookOpen, title: "A wiki per project", text: "Pages, sub-pages and full history, next to the work they describe." },
];

const FLOW: Array<{ column: IssueColumn; label: string }> = [
  { column: "todo", label: "To do" },
  { column: "in_progress", label: "In progress" },
  { column: "review", label: "Review" },
  { column: "done", label: "Done" },
];

function Mark({ className = "size-8 text-sm" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground ${className}`}
    >
      {PRODUCT_MARK}
    </span>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* About the workspace: what you're signing in to. Hidden on small screens. */}
      <section className="hidden flex-col justify-between border-r bg-sidebar px-12 py-10 lg:flex xl:px-16">
        <div className="flex items-center gap-2.5">
          <Mark />
          <span className="text-[15px] font-semibold">{PRODUCT_NAME}</span>
        </div>

        <div className="max-w-md space-y-10">
          <div className="space-y-4">
            <h2 className="text-[32px] leading-[1.15] font-semibold tracking-tight">
              The team&apos;s projects, issues and docs, in one place.
            </h2>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Every project stays in step with its GitHub repos, so what you see here is what&apos;s true on GitHub.
            </p>
          </div>

          <ol aria-label="How an issue moves on the board" className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px]">
            {FLOW.map((step, i) => (
              <li key={step.column} className="flex items-center gap-2">
                <span className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-background px-2.5 font-medium">
                  <IssueStatusIcon column={step.column} />
                  {step.label}
                </span>
                {i < FLOW.length - 1 ? (
                  <span aria-hidden className="text-muted-foreground">
                    →
                  </span>
                ) : null}
              </li>
            ))}
          </ol>

          <ul className="space-y-5">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="flex gap-3.5">
                <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md border bg-background">
                  <feature.icon className="size-4 text-muted-foreground" aria-hidden />
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{feature.title}</p>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-muted-foreground">Built for the Mantra4Change team.</p>
      </section>

      {/* Sign in */}
      <section className="flex min-h-screen flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            <Mark className="size-7 text-xs" />
            <span className="text-sm font-semibold">{PRODUCT_NAME}</span>
          </div>
          <ThemeMenu />
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm space-y-8">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
              <p className="text-sm text-muted-foreground">
                Use the GitHub account you work with. There&apos;s no separate password.
              </p>
            </div>

            <Suspense fallback={null}>
              <SignInError searchParams={searchParams} />
            </Suspense>

            <SignInButton />

            <div className="flex gap-3 rounded-lg border bg-surface px-4 py-3.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="space-y-1 text-[13px] leading-relaxed text-muted-foreground">
                <p>
                  <span className="font-medium text-foreground">Only workspace members can sign in.</span> If you can&apos;t get
                  in, ask a workspace admin.
                </p>
                <p>We read your GitHub name, picture and email. We never post on GitHub as you.</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground lg:text-left">© Mantra4Change · Internal use only</p>
      </section>
    </main>
  );
}

async function SignInError({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  if (!code) return null;
  // Signed in to GitHub fine, but not on the workspace's list: explain on its own page.
  if (code === "NOT_ALLOWED") redirect("/access-denied");
  return (
    <ErrorState title="You couldn't be signed in">{MESSAGES[code] ?? "Sign-in didn't complete. Please try again."}</ErrorState>
  );
}
