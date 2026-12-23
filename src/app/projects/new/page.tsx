import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Loading, inputClass } from "@/components/ui";
import { PageShell } from "@/components/page-shell";
import { createProjectAction } from "@/app/projects/actions";
import { requireAdminPage } from "@/server/auth/current-user";

export default function NewProjectPage() {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <NewProjectForm />
      </Suspense>
    </PageShell>
  );
}

async function NewProjectForm() {
  await requireAdminPage();
  return (
    <section className="max-w-lg space-y-6">
      <h1 className="text-xl font-semibold">New project</h1>
      <ActionForm action={createProjectAction} submitLabel="Create project" pendingLabel="Creating…" primary className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Name</span>
          <input name="name" required minLength={2} maxLength={80} className={inputClass} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Description</span>
          <textarea name="description" maxLength={500} rows={3} className={inputClass} />
        </label>
      </ActionForm>
    </section>
  );
}
