"use client";

// Project settings behind the Projects gear (H19, owner decision 3): the
// participation rules and the submission form, each with its own capability
// and save (H8, R011). The submission windows stay in Event settings › Dates.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useSearchParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { SettingsLayout } from "@/components/common/settings-layout";
import { useSectionDirty } from "@/hooks/use-section-dirty";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { EventConfigProvider } from "../../settings/event/event-config-context";
import { EventTab } from "../../settings/event/event-tab";
import { ProjectFormSection } from "./project-form-section";

export default function ProjectSettingsPage() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const canRules = useCan(CAPABILITIES.EVENT_MANAGE);
  const canForm = useCan(CAPABILITIES.PROJECTS_EDIT);
  const items = [
    canRules && {
      id: "rules",
      label: t("settingsGroupParticipation"),
      href: "/projects/settings?tab=rules",
    },
    canForm && { id: "form", label: t("projectFormTitle"), href: "/projects/settings?tab=form" },
  ].filter((item) => item !== false);
  const requested = searchParams.get("tab");
  const active = items.find((item) => item.id === requested)?.id ?? null;
  const shown = active ?? items[0]?.id ?? null;
  const { onDirtyChange } = useSectionDirty(shown);

  if (!shown) return <AccessDenied ask={t("projectAccessDeniedDesc")} />;

  return (
    <EventConfigProvider enabled={canRules}>
      <SettingsLayout
        title={t("projectSettingsTitle")}
        back={{ href: "/projects", label: t("manageProjects") }}
        groups={[{ id: "project", items }]}
        active={active}
        indexHref="/projects/settings"
      >
        <div key={shown}>
          {shown === "rules" ? (
            <EventTab view="participants" onDirtyChange={onDirtyChange} />
          ) : (
            <ProjectFormSection onDirtyChange={onDirtyChange} />
          )}
        </div>
      </SettingsLayout>
    </EventConfigProvider>
  );
}
