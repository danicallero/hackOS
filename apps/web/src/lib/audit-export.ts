import {
  auditFullSentence,
  auditGivenReason,
  auditSentenceText,
} from "@hackos/shared/audit-sentence";
import { intlLocales } from "@hackos/shared/intl";
import { auditAreaLabel, auditReader } from "./audit-reader";
import { exportCsv } from "./csv";
import { formatEventDate } from "./datetime";
import type { Translate } from "./i18n";
import type { AuditPage } from "./notifications";
import type { Language } from "./types";

/** H53: what the page shows of each entry, and nothing else of what the API answers. */
export function auditExportRows(page: AuditPage, t: Translate, language: Language): string[][] {
  const reader = auditReader(page.names, t, language);
  const cut = auditExportCut(page, t, language);
  return [
    [t("colWhen"), t("auditWhatHappened"), t("auditArea"), t("reasonLabel"), t("auditInitiatedBy")],
    ...page.items.map((row) => [
      formatEventDate(row.created_at, language, "numericDateTime24"),
      auditSentenceText(auditFullSentence(row, reader)),
      auditAreaLabel(row, reader),
      auditGivenReason(row.reason) ?? "",
      row.initiated_by == null ? "" : row.initiator_name || reader.words.gone.person,
    ]),
    // Whoever is sent the file did not see the notice on the page.
    ...(cut ? [["", cut, "", "", ""]] : []),
  ];
}

/** The notice of a file that does not hold everything that matched. */
export function auditExportCut(
  { items, total }: AuditPage,
  t: Translate,
  language: Language,
): string | null {
  if (total <= items.length) return null;
  const number = (value: number) => value.toLocaleString(intlLocales(language));
  return t("auditExportCut", { count: number(items.length), total: number(total) });
}

export function saveAuditExport(page: AuditPage, t: Translate, language: Language): void {
  const day = new Date().toISOString().slice(0, 10);
  exportCsv(`audit-${day}.csv`, auditExportRows(page, t, language));
}
