"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SETTINGS_NAV } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

/** Left-hand list of settings sections. Admin-only sections are hidden from members (the pages check too). */
export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  return <SettingsLinks isAdmin={isAdmin} pathname={usePathname()} />;
}

/** While the role loads: plain links, no URL read (it renders outside Suspense). */
export function SettingsNavSkeleton() {
  return <SettingsLinks isAdmin={false} pathname="" />;
}

function SettingsLinks({ isAdmin, pathname }: { isAdmin: boolean; pathname: string }) {
  return (
    <nav aria-label="Settings" className="flex gap-1 overflow-x-auto md:flex-col">
      {SETTINGS_NAV.filter((item) => !item.adminOnly || isAdmin).map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 shrink-0 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors",
              active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            {item.title}
          </Link>
        );
      })}
    </nav>
  );
}
