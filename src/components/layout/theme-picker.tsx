"use client";

import { useTheme } from "next-themes";
import { THEME_OPTIONS } from "@/components/layout/theme-menu";
import { useHydrated } from "@/hooks/use-hydrated";
import { cn } from "@/lib/utils";

/** Theme choice as three buttons, for the settings page. */
export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known in the browser; render no selection until then.
  const current = useHydrated() ? (theme ?? "system") : null;

  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-lg border p-0.5">
      {THEME_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={current === option.value}
          onClick={() => setTheme(option.value)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors [&_svg]:size-3.5",
            current === option.value ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <option.icon aria-hidden />
          {option.label}
        </button>
      ))}
    </div>
  );
}
