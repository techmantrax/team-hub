import { WorkspaceShell } from "@/components/layout/workspace-shell";

/** Every signed-in screen sits in the workspace shell. The breadcrumbs come from the @breadcrumbs slot. */
export default function WorkspaceLayout({ children, breadcrumbs }: LayoutProps<"/">) {
  return <WorkspaceShell breadcrumbs={breadcrumbs}>{children}</WorkspaceShell>;
}
