"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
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
  const { open: dialogOpen, value: displayedDialog, key: dialogKey } = useOverlayPresence(dialog);

  const overflow = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="outline" label={t("moreActions")}>
          <DotsThreeIcon aria-hidden="true" />
        </IconButton>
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
    <IconButton size={isMobile ? "icon" : "default"} label={t("newItem")} onClick={onCreate}>
      <PlusIcon aria-hidden="true" className="size-4" />
      {!isMobile && t("newItem")}
    </IconButton>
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
      {displayedDialog === "claimLimit" && (
        <ClaimLimitDialog key={dialogKey} open={dialogOpen} onClose={() => setDialog(null)} />
      )}
      {displayedDialog === "export" && (
        <ScheduleExportDialog
          key={dialogKey}
          open={dialogOpen}
          items={items}
          config={config}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
