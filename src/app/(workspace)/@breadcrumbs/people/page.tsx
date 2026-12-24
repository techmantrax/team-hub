import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function PeopleCrumbs() {
  return <BreadcrumbSlot segments={Promise.resolve(["people"])} />;
}
