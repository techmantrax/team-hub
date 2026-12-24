import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function ProjectsCrumbs() {
  return <BreadcrumbSlot segments={Promise.resolve(["projects"])} />;
}
