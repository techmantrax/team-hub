import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function OverviewCrumbs() {
  return <BreadcrumbSlot segments={Promise.resolve(["overview"])} />;
}
