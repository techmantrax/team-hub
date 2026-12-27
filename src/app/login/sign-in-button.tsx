"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { GitHubMark } from "@/components/brand/github-mark";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function SignInButton() {
  const [pending, setPending] = useState(false);

  return (
    <Button
      type="button"
      size="lg"
      className="h-11 w-full gap-2.5 text-[15px]"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const { error } = await authClient.signIn.social({ provider: "github", callbackURL: "/" });
        if (error) setPending(false);
      }}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <GitHubMark className="size-[18px]" />}
      {pending ? "Redirecting to GitHub…" : "Continue with GitHub"}
    </Button>
  );
}
