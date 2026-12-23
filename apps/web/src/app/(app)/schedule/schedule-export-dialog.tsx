"use client";

// H48, H59: client-side on purpose; exporting rows already on screen adds no data to audit (H53).

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FileCsvIcon } from "@phosphor-icons/react/dist/csr/FileCsv";
import { useState } from "react";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { downloadCsv } from "@/lib/csv";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { buildScheduleCsv, defaultExportColumns, scheduleCsvFilename } from "./schedule-export";
import { COLUMN_LABEL_KEYS, type ColumnId, type TableConfig } from "./schedule-table-config";

export function ScheduleExportDialog({
  open,
  items,
  config,
  onClose,
}: {
  open: boolean;
  items: PublicScheduleItem[];
  config: TableConfig;
  onClose: () => void;
}) {
  const { t, language } = useLocale();
  const audienceRoles = useAudienceRoles();
  const [selected, setSelected] = useState<Set<ColumnId>>(
    () => new Set(defaultExportColumns(config)),
  );
  // Roster column order, whatever the click order.
  const columns = config.order.filter((id) => selected.has(id));

  const [checked, setChecked] = useState(false);
  const missing = checked && columns.length === 0;

  function exportCsv() {
    setChecked(true);
    if (columns.length === 0) return;
    downloadCsv(
      scheduleCsvFilename(),
      buildScheduleCsv(items, columns, { t, language, roleNames: audienceRoles.names }),
    );
    onClose();
  }

  return (
    <Modal
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("exportCsvAction")}
      icon={FileCsvIcon}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button onClick={exportCsv}>
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </Button>
        </>
      }
    >
      <fieldset className="grid gap-1">
        <legend className="sr-only">{t("columnsLabel")}</legend>
        {config.order.map((id) => (
          <label
            key={id}
            htmlFor={`export-col-${id}`}
            className="flex min-h-9 items-center gap-2 rounded-control px-2 py-1.5 text-sm hover:bg-row-hover"
          >
            <Checkbox
              id={`export-col-${id}`}
              checked={selected.has(id)}
              onCheckedChange={(checked) =>
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (checked === true) next.add(id);
                  else next.delete(id);
                  return next;
                })
              }
            />
            <span>{t(COLUMN_LABEL_KEYS[id])}</span>
          </label>
        ))}
      </fieldset>
      {missing && <FieldError>{t("exportColumnRequired")}</FieldError>}
    </Modal>
  );
}
