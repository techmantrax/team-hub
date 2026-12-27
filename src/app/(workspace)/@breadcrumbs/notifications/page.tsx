import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function NotificationsCrumbs() {
  return <BreadcrumbSlot segments={Promise.resolve(["notifications"])} />;
}
