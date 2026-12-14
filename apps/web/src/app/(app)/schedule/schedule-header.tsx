"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { ClaimLimitDialog } from "./claim-limit-dialog";
import { type ScheduleView, ScheduleViewSwitch } from "./schedule-calendar-controls";
import { ScheduleExportDialog } from "./schedule-export-dialog";
import type { TableConfig } from "./schedule-table-config";

/** Title, view switch and page actions on one row, so the programme starts higher (H59, H70). */
export function ScheduleHeader({
  view,
  onViewChange,
  canEdit,
  onCreate,
  items,
  config,
}: {
  view: ScheduleView;
  onViewChange: (view: ScheduleView) => void;
  canEdit: boolean;
  onCreate: () => void;
  /** The rows currently shown, which is what the export holds. */
  items: PublicScheduleItem[];
  config: TableConfig;
}) {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const [dialog, setDialog] = useState<"claimLimit" | "export" | null>(null);

  const overflow = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="outline" aria-label={t("moreActions")}>
          <DotsThreeIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canEdit && (
          <DropdownMenuItem onSelect={() => setDialog("claimLimit")}>
            {t("slotClaimLimit")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => setDialog("export")}>
          {t("exportCsvAction")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const create = canEdit && (
    <Button size={isMobile ? "icon" : "default"} aria-label={t("newItem")} onClick={onCreate}>
      <PlusIcon aria-hidden="true" className="size-4" />
      {!isMobile && t("newItem")}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={t("manageSchedule")}
        nav={<ScheduleViewSwitch view={view} onChange={onViewChange} />}
        mobileAction={
          <div className="flex gap-2">
            {create}
            {overflow}
          </div>
        }
        actions={
          isMobile ? undefined : (
            <>
              {overflow}
              {create}
            </>
          )
        }
      />
      {dialog === "claimLimit" && <ClaimLimitDialog onClose={() => setDialog(null)} />}
      {dialog === "export" && (
        <ScheduleExportDialog items={items} config={config} onClose={() => setDialog(null)} />
      )}
    </>
  );
}
