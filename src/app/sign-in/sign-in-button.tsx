"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function SignInButton() {
  const [pending, setPending] = useState(false);

  return (
    <Button
      type="button"
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const { error } = await authClient.signIn.social({ provider: "github", callbackURL: "/" });
        if (error) setPending(false);
      }}
    >
      {pending ? "Redirecting to GitHub…" : "Sign in with GitHub"}
    </Button>
  );
}
