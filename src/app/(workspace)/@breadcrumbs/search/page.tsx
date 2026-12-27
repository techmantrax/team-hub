import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function SearchCrumbs() {
  return <BreadcrumbSlot segments={Promise.resolve(["search"])} />;
}
