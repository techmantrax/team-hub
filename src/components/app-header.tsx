import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { isAuthBypassEnabled, requireUser } from "@/server/auth/current-user";
import { SignOutButton } from "@/components/sign-out-button";

export function AppHeader() {
  return (
    <header className="border-b border-zinc-200">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
        <div className="flex items-center gap-6 text-sm">
          <Link href="/" className="font-semibold">
            Team Hub
          </Link>
          <Suspense fallback={null}>
            <AdminLinks />
          </Suspense>
        </div>
        <Suspense fallback={<span className="text-sm text-zinc-400">…</span>}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}

async function AdminLinks() {
  const person = await requireUser();
  if (person.role !== "admin") return null;
  return (
    <Link href="/admin/people" className="text-zinc-600 hover:text-zinc-900">
      People
    </Link>
  );
}

async function UserMenu() {
  const person = await requireUser();
  return (
    <div className="flex items-center gap-3 text-sm">
      {person.avatarUrl ? (
        <Image src={person.avatarUrl} alt="" width={24} height={24} className="rounded-full" />
      ) : null}
      <span className="text-zinc-700">{person.login}</span>
      {isAuthBypassEnabled() ? (
        <span className="rounded border border-zinc-400 px-2 py-0.5 text-xs text-zinc-700">Sign-in bypassed (dev)</span>
      ) : (
        <SignOutButton />
      )}
    </div>
  );
}
