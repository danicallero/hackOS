"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { AccessDenied } from "@/components/common/access-denied";
import { SettingsLayout } from "@/components/common/settings-layout";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { useHelpdeskSchedule } from "@/hooks/use-helpdesk-schedule";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { HelpdeskError } from "../shared";
import { HoursEditor } from "./hours-editor";

/** H64: organizers set when the help desk accepts new requests, behind the help desk's gear. */
export default function HelpdeskHoursPage() {
  const { t } = useLocale();
  const allowed = useCan(CAPABILITIES.HELPDESK_MANAGE);
  const resource = useHelpdeskSchedule(allowed);
  if (!allowed) return <AccessDenied ask={t("helpDeskDeniedDesc")} />;
  return (
    <SettingsLayout
      title={t("helpDeskHours")}
      back={{ href: "/help-desk", label: t("helpDeskTitle") }}
      groups={[
        {
          id: "hours",
          items: [{ id: "hours", label: t("helpDeskHours"), href: "/help-desk/hours" }],
        },
      ]}
      active={null}
      indexHref="/help-desk/hours"
    >
      {resource.error ? <HelpdeskError error={resource.error} retry={resource.reload} /> : null}
      {resource.data ? (
        <HoursEditor schedule={resource.data} onSaved={resource.mutate} />
      ) : resource.loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={7} compact />
        </SkeletonRegion>
      ) : null}
    </SettingsLayout>
  );
}
