import type { ReactNode } from "react";

/** One setting: label and explanation on the left, the control or value on the right. */
export function SettingsRow({ label, description, children }: { label: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">{label}</p>
        {description ? <p className="text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      <div className="shrink-0 text-sm">{children}</div>
    </div>
  );
}

/** A titled group of settings rows. */
export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1">
      <h2 className="text-base font-semibold">{title}</h2>
      {description ? <p className="text-[13px] text-muted-foreground">{description}</p> : null}
      <div className="divide-y border-t">{children}</div>
    </section>
  );
}
