import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, Loading, primaryButtonClass } from "@/components/ui";
import { PageShell } from "@/components/page-shell";
import { requireUser } from "@/server/auth/current-user";
import { listProjects } from "@/server/projects/projects.service";

export default function ProjectsPage() {
  return (
    <PageShell>
      <Suspense fallback={<Loading />}>
        <ProjectList />
      </Suspense>
    </PageShell>
  );
}

async function ProjectList() {
  const actor = await requireUser();
  const projects = await listProjects(actor);

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Projects</h1>
        {actor.role === "admin" ? (
          <Link href="/projects/new" className={primaryButtonClass}>
            New project
          </Link>
        ) : null}
      </div>
      {projects.length === 0 ? (
        <EmptyState>
          No projects yet.{actor.role === "admin" ? " Create one and link its GitHub repos." : " An admin can create one."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
          {projects.map((project) => (
            <li key={project.id} className="py-3">
              <Link href={`/projects/${project.slug}`} className="font-medium hover:underline">
                {project.name}
              </Link>
              {project.description ? <p className="text-sm text-zinc-600">{project.description}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
