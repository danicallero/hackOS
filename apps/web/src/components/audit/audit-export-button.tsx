"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { auditExportCut, saveAuditExport } from "@/lib/audit-export";
import { useLocale } from "@/lib/i18n";
import { type AuditFilters, notificationsApi } from "@/lib/notifications";
import { toast } from "@/lib/toast";

const CUT_NOTICE_MS = 12_000;

/** H53: the entries the filters leave, as a CSV that reads like the page. */
export function AuditExportButton({
  filters,
  disabled,
}: {
  filters: () => AuditFilters;
  disabled: boolean;
}) {
  const { t, language } = useLocale();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const page = await notificationsApi.exportAudit(filters());
      saveAuditExport(page, t, language);
      const cut = auditExportCut(page, t, language);
      if (cut) toast.warning(cut, { title: t("auditExportCutTitle"), duration: CUT_NOTICE_MS });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("auditExportFailed")), t("auditExportFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="outline"
      onClick={() => void download()}
      disabled={disabled || busy}
      loading={busy}
    >
      <DownloadSimpleIcon aria-hidden="true" />
      {t("export")}
    </Button>
  );
}
