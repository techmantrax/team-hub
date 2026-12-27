import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function IssuesCrumbs() {
  return <BreadcrumbSlot segments={Promise.resolve(["issues"])} />;
}
