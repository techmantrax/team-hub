import { ArrowLeft, LogOut, ShieldX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, primaryButtonClass } from "@/components/common";
import { ThemeMenu } from "@/components/layout/theme-menu";
import { PRODUCT_MARK, PRODUCT_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: "No access" };

/** Where a GitHub account that isn't on the workspace's list lands after signing in. */
export default function AccessDeniedPage() {
  return (
    <main className="flex min-h-screen flex-col bg-background px-6 py-6 sm:px-10">
      <div className="flex items-center justify-between">
        <Link href="/login" className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="inline-flex size-7 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
          >
            {PRODUCT_MARK}
          </span>
          <span className="text-sm font-semibold">{PRODUCT_NAME}</span>
        </Link>
        <ThemeMenu />
      </div>

      <div className="flex flex-1 items-center justify-center py-12">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-4">
            <span className="inline-flex size-10 items-center justify-center rounded-lg border bg-surface">
              <ShieldX className="size-5 text-destructive" aria-hidden />
            </span>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">Your GitHub account doesn&apos;t have access</h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {PRODUCT_NAME} is open to people a workspace admin has invited. Ask an admin to invite your GitHub username, then
                sign in again.
              </p>
            </div>
          </div>

          <div className="rounded-lg border bg-surface px-4 py-3.5 text-[13px] leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Signed in to GitHub with a different account?</p>
            <p>Sign out of GitHub first, then sign in here with the account you were invited with.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href="/login" className={primaryButtonClass}>
              <ArrowLeft />
              Back to sign in
            </Link>
            <a href="https://github.com/logout" target="_blank" rel="noreferrer" className={buttonClass}>
              <LogOut />
              Sign out of GitHub
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
