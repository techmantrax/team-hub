import { Suspense } from "react";
import { SignInButton } from "@/app/sign-in/sign-in-button";

const MESSAGES: Record<string, string> = {
  NOT_ALLOWED: "Your GitHub account is not a member of this workspace. Ask an admin to add you to the GitHub org.",
  SIGN_IN_CHECK_FAILED: "We could not confirm your access with GitHub. Please try again.",
};

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="flex flex-1 items-center justify-center px-6">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Team Hub</h1>
          <p className="text-sm text-zinc-600">Sign in with the GitHub account you use for work.</p>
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
    <p role="alert" className="rounded border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-800">
      {MESSAGES[code] ?? "Sign-in did not complete. Please try again."}
    </p>
  );
}
