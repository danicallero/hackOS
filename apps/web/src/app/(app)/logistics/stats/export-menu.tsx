"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { StatisticsExportPanel } from "@/components/exports/statistics-export-panel";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

/** H27 */
export function StatsExportMenu({
  statistics,
  attendance,
  compact,
}: {
  statistics: boolean;
  attendance: boolean;
  compact: boolean;
}) {
  const { t } = useLocale();
  const [panelOpen, setPanelOpen] = useState(false);
  if (!statistics && !attendance) return null;
  const open = attendance ? undefined : () => setPanelOpen(true);
  const trigger = compact ? (
    <IconButton variant="outline" label={t("export")} onClick={open}>
      <DownloadSimpleIcon aria-hidden="true" />
    </IconButton>
  ) : (
    <Button variant="outline" onClick={open}>
      <DownloadSimpleIcon aria-hidden="true" />
      {t("export")}
    </Button>
  );
  const panel = statistics && (
    <StatisticsExportPanel trigger={null} open={panelOpen} onOpenChange={setPanelOpen} />
  );
  if (!attendance)
    return (
      <>
        {trigger}
        {panel}
      </>
    );
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {statistics && (
            <DropdownMenuItem onSelect={() => setPanelOpen(true)}>
              {t("statisticsExportTitle")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <a href={`${API_URL}/api/exports/attendance.csv`}>{t("exportAttendance")}</a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={`${API_URL}/api/exports/staff-scan-stats.csv`}>{t("exportStaffScanStats")}</a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {panel}
    </>
  );
}
