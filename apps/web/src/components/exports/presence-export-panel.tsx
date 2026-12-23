"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { type ReactNode, useMemo, useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { ExportSensitivityNote } from "@/components/exports/export-sensitivity-note";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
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
      footer={null}
    >
      <div className="flex flex-wrap items-end gap-3">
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
      </div>
      <div className="border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 first:pt-0">
          <span className="type-label">{t("presenceHoursSummary")}</span>
          <LinkButton
            variant="outline"
            aria-label={t("exportNamed", { name: t("presenceHoursSummary") })}
            href={hoursUrl("reduced")}
          >
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </LinkButton>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
          <span className="type-label">{t("presenceHoursDetailed")}</span>
          <LinkButton
            variant="outline"
            aria-label={t("exportNamed", { name: t("presenceHoursDetailed") })}
            href={hoursUrl("full")}
          >
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </LinkButton>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
          <span className="flex min-w-0 flex-wrap items-center gap-2 type-label">
            {t("exportPresenceRegister")} <ExportSensitivityNote />
          </span>
          <LinkButton
            variant="outline"
            aria-label={t("exportPresenceRegister")}
            href={`${API_URL}/api/exports/presence-log.csv`}
          >
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </LinkButton>
        </div>
      </div>
    </SidePanelEditor>
  );
}
