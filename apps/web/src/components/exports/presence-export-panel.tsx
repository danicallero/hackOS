"use client";

import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { type ReactNode, useMemo, useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { ExportRow } from "@/components/exports/export-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

export function PresenceExportPanel({
  trigger,
  open,
  onOpenChange,
}: {
  trigger?: ReactNode;
  /** `onOpenChange` means a menu opens the panel, so it has no trigger. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const [minHours, setMinHours] = useState("");

  const hoursUrl = useMemo(
    () => (format: "reduced" | "full") => {
      const params = new URLSearchParams({ format });
      if (minHours.trim()) params.set("minHours", minHours.trim());
      return `${API_URL}/api/presence/hours/export.csv?${params.toString()}`;
    },
    [minHours],
  );

  return (
    <SidePanelEditor
      icon={ClockIcon}
      open={open}
      dirty={false}
      onOpenChange={onOpenChange}
      trigger={
        onOpenChange
          ? undefined
          : (trigger ?? (
              <Button variant="outline">
                <DownloadSimpleIcon aria-hidden="true" />
                {t("export")}
              </Button>
            ))
      }
      title={t("presenceExportTitle")}
    >
      <div className="space-y-(--space-within-section)">
        <div className="w-32 space-y-(--space-related)">
          <Label htmlFor="export-min-hours">{t("minHoursLabel")}</Label>
          <Input
            id="export-min-hours"
            type="number"
            min={0}
            step="0.5"
            value={minHours}
            onChange={(event) => setMinHours(event.target.value)}
            placeholder="0"
          />
        </div>
        <div>
          <ExportRow name={t("presenceHoursSummary")} href={hoursUrl("reduced")} />
          <ExportRow name={t("presenceHoursDetailed")} href={hoursUrl("full")} />
          <ExportRow
            name={t("presenceRegister")}
            note={t("exportContainsPii")}
            href={`${API_URL}/api/exports/presence-log.csv`}
          />
        </div>
      </div>
    </SidePanelEditor>
  );
}
