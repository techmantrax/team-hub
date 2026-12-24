"use client";

import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { UserAvatar } from "@/components/common/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import type { ShellUser } from "@/server/workspace/shell";

export function UserMenu({ user }: { user: ShellUser }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Your account">
          <UserAvatar person={user} size={24} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2 font-normal">
          <UserAvatar person={user} size={32} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{user.name ?? user.login}</p>
            <p className="truncate font-mono text-xs text-muted-foreground">@{user.login}</p>
          </div>
        </DropdownMenuLabel>
        <div className="flex gap-1.5 px-2 pb-2">
          <Badge variant="outline" className="capitalize">
            {user.role}
          </Badge>
          {user.bypass ? <Badge variant="outline">Sign-in bypassed (dev)</Badge> : null}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href="/settings/general">
              <Settings />
              Settings
            </Link>
          </DropdownMenuItem>
          {user.bypass ? null : (
            <DropdownMenuItem
              disabled={pending}
              onSelect={() =>
                startTransition(async () => {
                  await authClient.signOut();
                  router.replace("/sign-in");
                })
              }
            >
              <LogOut />
              Sign out
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
