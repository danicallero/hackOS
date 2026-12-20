"use client";

// Project participation rules and the submission form (H19): each view keeps
// its own capability and save (H8, R011).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useEffect, useState } from "react";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { EventTab } from "./event-tab";
import { ProjectFormSection } from "./project-form-section";

export function ProjectsTab({
  onDirtyChange,
  initialView = "participation",
}: {
  onDirtyChange: (dirty: boolean) => void;
  initialView?: "participation" | "form";
}) {
  const { t } = useLocale();
  const canEvent = useCan(CAPABILITIES.EVENT_MANAGE);
  const canForm = useCan(CAPABILITIES.PROJECTS_EDIT);
  const views = [canEvent && ("participation" as const), canForm && ("form" as const)].filter(
    (view) => view !== false,
  );
  const { tab, setTab } = useUrlTab({
    values: views,
    defaultValue: views.includes(initialView) ? initialView : views[0],
    param: "view",
  });
  const [participationDirty, setParticipationDirty] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const dirty = participationDirty || formDirty;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const content = {
    participation: <EventTab view="participants" onDirtyChange={setParticipationDirty} />,
    form: <ProjectFormSection onDirtyChange={setFormDirty} />,
  };

  if (views.length === 1) return content[views[0]];

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-6">
      <UnderlineNav
        label={t("projects")}
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "participation", label: t("settingsGroupParticipation") },
          { value: "form", label: t("projectFormTitle") },
        ]}
      />
      {/* Mounted while hidden so unsaved edits survive switching views. */}
      {views.map((view) => (
        <TabsContent key={view} value={view} forceMount className="data-[state=inactive]:hidden">
          {content[view]}
        </TabsContent>
      ))}
    </Tabs>
  );
}
