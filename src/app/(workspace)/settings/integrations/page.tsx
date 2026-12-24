import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState, SettingsRow, SettingsSection } from "@/components/common";
import { loadDemoWorkspaceAction, removeDemoWorkspaceAction } from "@/actions/demo";
import { ActionForm } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { requireAdminPage } from "@/server/auth/current-user";
import { isDemoWorkspaceLoaded } from "@/server/workspace/demo";
import { getIntegrationStatus } from "@/server/workspace/integrations";

export const metadata: Metadata = { title: "Integrations" };

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <Integrations />
    </Suspense>
  );
}

function State({ ok, children }: { ok: boolean; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px]">
      <span aria-hidden className={`size-1.5 rounded-full ${ok ? "bg-success" : "bg-destructive"}`} />
      {children}
    </span>
  );
}

function Setting({ name }: { name: string }) {
  return <code className="font-mono text-xs text-foreground">{name}</code>;
}

async function Integrations() {
  const admin = await requireAdminPage();
  const status = getIntegrationStatus(admin);
  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        Read from this deployment&apos;s environment ({status.environment}). Values are never shown. Setup steps are in{" "}
        <Setting name="docs/github-app-setup.md" /> and <Setting name="ENVIRONMENT.md" />.
      </p>

      <SettingsSection title="GitHub">
        <SettingsRow
          label="GitHub App"
          description={
            status.github.app ? (
              <>
                Installed for <span className="font-mono">{status.github.org}</span>. Used to read and write issues.
              </>
            ) : status.github.demo ? (
              <>
                Demo mode: sample repos and issues stand in for GitHub (<Setting name="DEMO_MODE" />
                ). Missing for the real app:{" "}
                {status.github.missing.map((name, i) => (
                  <span key={name}>
                    {i > 0 ? ", " : null}
                    <Setting name={name} />
                  </span>
                ))}
                .
              </>
            ) : (
              <>
                Missing{" "}
                {status.github.missing.map((name, i) => (
                  <span key={name}>
                    {i > 0 ? ", " : null}
                    <Setting name={name} />
                  </span>
                ))}
                .
              </>
            )
          }
        >
          {status.github.demo ? (
            <Badge variant="outline">Demo data</Badge>
          ) : (
            <State ok={status.github.app}>{status.github.app ? "Connected" : "Not connected"}</State>
          )}
        </SettingsRow>
        <SettingsRow
          label="Webhooks"
          description={
            <>
              Keeps issues current between syncs. Needs <Setting name="GITHUB_WEBHOOK_SECRET" />.
            </>
          }
        >
          <State ok={status.github.webhooks}>{status.github.webhooks ? "Secret set" : "Not set"}</State>
        </SettingsRow>
        <SettingsRow label="Sign in with GitHub" description={<>The app&apos;s OAuth client ID and secret.</>}>
          <State ok={status.github.signIn}>{status.github.signIn ? "Configured" : "Not configured"}</State>
        </SettingsRow>
      </SettingsSection>

      {status.github.demo ? <DemoWorkspace loaded={await isDemoWorkspaceLoaded()} /> : null}

      <SettingsSection title="Platform">
        <SettingsRow
          label="File storage"
          description={
            status.storage.driver === "blob" ? (
              "Private Vercel Blob store."
            ) : status.storage.driver === "local" ? (
              "Local disk (.data/uploads). For development only."
            ) : (
              <>
                Vercel has no writable disk. Set <Setting name="BLOB_READ_WRITE_TOKEN" />.
              </>
            )
          }
        >
          <State ok={status.storage.driver !== "missing"}>
            {status.storage.driver === "blob" ? "Vercel Blob" : status.storage.driver === "local" ? "Local disk" : "Missing"}
          </State>
        </SettingsRow>
        <SettingsRow
          label="Background jobs"
          description={
            status.jobs.mode === "inline"
              ? "Imports and webhooks run inside the request. Fine locally; production needs Inngest."
              : status.jobs.mode === "inngest-dev"
                ? "Local Inngest dev server."
                : "Inngest cloud: retries, schedules and run history."
          }
        >
          <State ok={status.jobs.mode !== "inline" || status.environment === "local"}>
            {status.jobs.mode === "inngest-cloud" ? "Inngest" : status.jobs.mode === "inngest-dev" ? "Inngest (dev)" : "Inline"}
          </State>
        </SettingsRow>
        <SettingsRow
          label="Sign-in bypass"
          description="Development only: everyone is signed in as one admin. Refused on production."
        >
          {status.auth.bypass ? (
            <Badge variant="outline">On (dev)</Badge>
          ) : (
            <span className="text-[13px] text-muted-foreground">Off</span>
          )}
        </SettingsRow>
      </SettingsSection>
    </>
  );
}

function DemoWorkspace({ loaded }: { loaded: boolean }) {
  return (
    <SettingsSection
      title="Demo workspace"
      description="Sample projects, repos, issues, people, wiki pages and a document, so every screen can be tried before GitHub is connected. Development only."
    >
      <SettingsRow
        label={loaded ? "Demo workspace loaded" : "Load demo workspace"}
        description={
          loaded
            ? "Remove deletes the demo projects with everything in them, the demo people and the sample GitHub data. Your own projects stay."
            : "Creates two projects (Website, Data platform), links three sample repos and imports their issues."
        }
      >
        {loaded ? (
          <ActionForm
            action={removeDemoWorkspaceAction}
            submitLabel="Remove demo data"
            pendingLabel="Removing…"
            size="sm"
            destructive
            className="flex flex-col items-end gap-2"
            confirmTitle="Remove the demo workspace?"
            confirm="The demo projects, their issues, wiki pages and document, the demo people and the sample GitHub data are deleted. Your own projects are not touched."
          />
        ) : (
          <ActionForm
            action={loadDemoWorkspaceAction}
            submitLabel="Load demo workspace"
            pendingLabel="Loading…"
            size="sm"
            primary
            className="flex flex-col items-end gap-2"
          />
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
