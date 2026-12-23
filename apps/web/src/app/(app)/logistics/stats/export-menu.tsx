"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { useState } from "react";
import { SplitButton } from "@/components/common/split-button";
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
}: {
  statistics: boolean;
  attendance: boolean;
}) {
  const { t } = useLocale();
  const [panelOpen, setPanelOpen] = useState(false);
  if (!statistics && !attendance) return null;
  const label = (
    <>
      <DownloadSimpleIcon aria-hidden="true" />
      {t("export")}
    </>
  );
  const files = attendance && (
    <>
      <DropdownMenuItem asChild>
        <a href={`${API_URL}/api/exports/attendance.csv`}>{t("exportAttendance")}</a>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <a href={`${API_URL}/api/exports/staff-scan-stats.csv`}>{t("exportStaffScanStats")}</a>
      </DropdownMenuItem>
    </>
  );
  // Neither file is the usual one, so without the panel nothing leads.
  if (!statistics)
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">{label}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">{files}</DropdownMenuContent>
      </DropdownMenu>
    );
  return (
    <>
      <SplitButton onClick={() => setPanelOpen(true)} menuLabel={t("otherExports")} menu={files}>
        {label}
      </SplitButton>
      <StatisticsExportPanel trigger={null} open={panelOpen} onOpenChange={setPanelOpen} />
    </>
  );
}
