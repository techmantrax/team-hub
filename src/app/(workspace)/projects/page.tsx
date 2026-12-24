import { FolderPlus, LayoutList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, LoadingState, PageHeader, primaryButtonClass } from "@/components/common";
import { ProjectMark } from "@/components/layout/project-mark";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { requireUser } from "@/server/auth/current-user";
import { listProjects } from "@/server/projects/projects.service";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  return (
    <PageShell>
      <Suspense fallback={<LoadingState rows={4} />}>
        <ProjectList searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ProjectList({ searchParams }: Pick<PageProps<"/projects">, "searchParams">) {
  const actor = await requireUser();
  const isAdmin = actor.role === "admin";
  const showArchived = isAdmin && (await searchParams).archived === "1";
  const projects = await listProjects(actor, { includeArchived: showArchived });

  return (
    <>
      <PageHeader
        title="Projects"
        description="Every project is visible to everyone in the workspace."
        actions={
          isAdmin ? (
            <Link href="/projects/new" className={primaryButtonClass}>
              <FolderPlus />
              New project
            </Link>
          ) : null
        }
      />
      {projects.length === 0 ? (
        <EmptyState icon={LayoutList} title="No projects yet">
          {isAdmin ? "Create one and link its GitHub repos." : "An admin creates projects. They show up here."}
        </EmptyState>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[40%]">Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="w-32 text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((project) => (
                <TableRow key={project.id}>
                  <TableCell>
                    <Link
                      href={`/projects/${project.slug}`}
                      className="inline-flex items-center gap-2 font-medium hover:underline"
                    >
                      <ProjectMark name={project.name} />
                      {project.name}
                    </Link>
                    {project.archived ? (
                      <Badge variant="outline" className="ml-2">
                        Archived
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-0 truncate text-muted-foreground">{project.description || "—"}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{formatDate(project.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {isAdmin ? (
        <Link
          href={showArchived ? "/projects" : "/projects?archived=1"}
          className="text-[13px] text-muted-foreground hover:text-foreground"
        >
          {showArchived ? "Hide archived projects" : "Show archived projects"}
        </Link>
      ) : null}
    </>
  );
}
