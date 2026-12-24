import { Suspense } from "react";
import { SignInButton } from "@/app/sign-in/sign-in-button";
import { ErrorState } from "@/components/common/error-state";
import { PRODUCT_MARK, PRODUCT_NAME } from "@/lib/brand";

const MESSAGES: Record<string, string> = {
  NOT_ALLOWED: "Your GitHub account is not a member of this workspace. Ask an admin to add you to the GitHub org.",
  SIGN_IN_CHECK_FAILED: "We could not confirm your access with GitHub. Please try again.",
};

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-6">
      <div className="w-full max-w-sm space-y-6 rounded-xl border bg-card p-8 shadow-sm">
        <div className="space-y-3">
          <span
            aria-hidden
            className="inline-flex size-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
          >
            {PRODUCT_MARK}
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Sign in to {PRODUCT_NAME}</h1>
            <p className="text-sm text-muted-foreground">Use the GitHub account you work with.</p>
          </div>
        </div>
        <Suspense fallback={null}>
          <SignInError searchParams={searchParams} />
        </Suspense>
        <SignInButton />
      </div>
    </main>
  );
}

async function SignInError({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { error } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  if (!code) return null;
  return (
    <ErrorState title="You couldn't be signed in">{MESSAGES[code] ?? "Sign-in did not complete. Please try again."}</ErrorState>
  );
}
