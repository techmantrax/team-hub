import { BreadcrumbSlot } from "@/components/layout/breadcrumb-slot";

export default function SettingsCrumbs({ params }: { params: Promise<{ rest: string[] }> }) {
  return <BreadcrumbSlot segments={params.then(({ rest }) => ["settings", ...rest])} />;
}
