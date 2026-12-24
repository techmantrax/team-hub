import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState, SettingsRow, SettingsSection, UserAvatar } from "@/components/common";
import { ThemePicker } from "@/components/layout/theme-picker";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Settings" };

export default function GeneralSettingsPage() {
  return (
    <>
      <SettingsSection title="Appearance">
        <SettingsRow label="Theme" description="System follows your computer's light or dark setting.">
          <ThemePicker />
        </SettingsRow>
      </SettingsSection>
      <Suspense fallback={<LoadingState rows={3} />}>
        <Profile />
      </Suspense>
    </>
  );
}

async function Profile() {
  const person = await requireUser();
  return (
    <SettingsSection title="Your profile" description="Name and picture come from GitHub and refresh each time you sign in.">
      <SettingsRow label="GitHub account">
        <span className="flex items-center gap-2">
          <UserAvatar person={person} size={24} />
          <span>{person.name ?? person.login}</span>
          <span className="font-mono text-xs text-muted-foreground">@{person.login}</span>
        </span>
      </SettingsRow>
      <SettingsRow label="Role" description="Admins create projects, manage people and see sync settings.">
        <Badge variant="outline" className="capitalize">
          {person.role}
        </Badge>
      </SettingsRow>
    </SettingsSection>
  );
}
