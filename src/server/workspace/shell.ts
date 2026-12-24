import { cache } from "react";
import { isAuthBypassEnabled, requireUser } from "@/server/auth/current-user";
import { getGitHubConnection } from "@/server/github/gateway";
import { listProjects } from "@/server/projects/projects.service";

/** What the shell (sidebar, header, Go-to menu) shows. Only plain data: it is passed to client components. */
export type ShellUser = {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  role: "admin" | "member";
  bypass: boolean;
};
export type ShellProject = { slug: string; name: string };
export type ShellData = { user: ShellUser; projects: ShellProject[]; demo: boolean };

/** Loaded once per request, shared by the sidebar and the header. */
export const getShellData = cache(async (): Promise<ShellData> => {
  const person = await requireUser();
  const projects = await listProjects(person);
  return {
    user: {
      login: person.login,
      name: person.name,
      avatarUrl: person.avatarUrl,
      role: person.role,
      bypass: isAuthBypassEnabled(),
    },
    projects: projects.map((p) => ({ slug: p.slug, name: p.name })),
    demo: (() => {
      const connection = getGitHubConnection();
      return connection.connected && connection.demo;
    })(),
  };
});
