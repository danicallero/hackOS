"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { MoreMenu } from "@/components/common/more-menu";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { ClaimLimitPanel } from "./claim-limit-panel";
import { ScheduleExportDialog } from "./schedule-export-dialog";
import type { TableConfig } from "./schedule-table-config";

/** H59, H70 */
export function ScheduleHeader({
  canEdit,
  onCreate,
  items,
  config,
  nav,
}: {
  nav: React.ReactNode;
  canEdit: boolean;
  onCreate: () => void;
  items: PublicScheduleItem[];
  config: TableConfig;
}) {
  const { t } = useLocale();
  const [dialog, setDialog] = useState<"claimLimit" | "export" | null>(null);
  const { open: dialogOpen, value: displayedDialog, key: dialogKey } = useOverlayPresence(dialog);

  const overflow = (
    <MoreMenu>
      {canEdit && (
        <DropdownMenuItem onSelect={() => setDialog("claimLimit")}>
          {t("slotClaimLimit")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => setDialog("export")}>
        {t("exportCsvAction")}
      </DropdownMenuItem>
    </MoreMenu>
  );
  const create = canEdit && (
    <Button onClick={onCreate}>
      <PlusIcon aria-hidden="true" />
      {t("newItem")}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={t("workspaceProgramme")}
        nav={nav}
        primaryAction={create}
        secondaryActions={overflow}
      />
      {displayedDialog === "claimLimit" && (
        <ClaimLimitPanel key={dialogKey} open={dialogOpen} onClose={() => setDialog(null)} />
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
