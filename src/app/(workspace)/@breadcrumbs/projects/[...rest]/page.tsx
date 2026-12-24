import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

/**
 * Breadcrumbs for everything under /projects (the list itself is ../page.tsx). Each section has its own slot
 * page: a catch-all at the root of the group would also match /sign-in and break it.
 */
export default function ProjectCrumbs({ params }: { params: Promise<{ rest: string[] }> }) {
  return <BreadcrumbSlot segments={params.then(({ rest }) => ["projects", ...rest])} />;
}
