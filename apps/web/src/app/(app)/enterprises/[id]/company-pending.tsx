"use client";

import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { textForDisplay } from "@/lib/challenges";
import { deadlineText, type PendingItem } from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";

/** H73: what the company still has to do, each with where to do it; one line once nothing is left. */
export function PendingSection({ items }: { items: PendingItem[] | null }) {
  const { t, language } = useLocale();
  if (!items) return null;
  const pending = items.filter((item) => !item.done);
  return (
    <PageSection prominent title={t("pendingTitle")}>
      {pending.length === 0 ? (
        <p className="py-2 text-sm">{t("pendingNothing")}</p>
      ) : (
        <RowList>
          {pending.map((item) => {
            return (
              <PageRow
                key={item.key}
                href={item.href}
                title={
                  "key" in item.name
                    ? t(item.name.key)
                    : textForDisplay(item.name.text, language) || t("untitledChallenge")
                }
                subtitle={t(item.status, item.statusVars)}
                trailing={deadlineText(item.dueDate, t, language)}
              />
            );
          })}
        </RowList>
      )}
    </PageSection>
  );
}
