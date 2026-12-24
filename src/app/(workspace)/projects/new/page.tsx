import type { Metadata } from "next";
import { Suspense } from "react";
import { createProjectAction } from "@/actions/projects";
import { ActionForm } from "@/components/action-form";
import { LoadingState, PageHeader, inputClass, labelClass } from "@/components/common";
import { PageShell } from "@/components/page-shell";
import { requireAdminPage } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <PageShell className="max-w-xl">
      <Suspense fallback={<LoadingState rows={3} />}>
        <NewProjectForm />
      </Suspense>
    </PageShell>
  );
}

async function NewProjectForm() {
  await requireAdminPage();
  return (
    <>
      <PageHeader title="New project" description="You can link GitHub repos once the project exists." />
      <ActionForm
        action={createProjectAction}
        submitLabel="Create project"
        pendingLabel="Creating…"
        primary
        className="space-y-5"
      >
        <label className="block space-y-1.5">
          <span className={labelClass}>Name</span>
          <input name="name" required minLength={2} maxLength={80} autoFocus className={inputClass} placeholder="e.g. Website" />
        </label>
        <label className="block space-y-1.5">
          <span className={labelClass}>Description</span>
          <textarea
            name="description"
            maxLength={500}
            rows={3}
            className={inputClass}
            placeholder="One line on what this project is for"
          />
        </label>
      </ActionForm>
    </>
  );
}
