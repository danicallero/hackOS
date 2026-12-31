"use client";

import { EmptyState } from "@/components/common/empty-state";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { textForDisplay } from "@/lib/challenges";
import { deadlineText, nextPending, type PendingItem } from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";

/** H73: what is still missing, nearest deadline first. Without `linked` the rows only say it. */
export function PendingRows({ items, linked = true }: { items: PendingItem[]; linked?: boolean }) {
  const { t, language } = useLocale();
  return (
    <RowList>
      {items
        .filter((item) => !item.done)
        .map((item) => (
          <PageRow
            key={item.key}
            href={linked ? item.href : null}
            title={
              "text" in item.name
                ? textForDisplay(item.name.text, language) || t("untitledChallenge")
                : t(item.name.key)
            }
            subtitle={t(item.status, item.statusVars)}
            trailing={deadlineText(item.dueDate, t, language)}
          />
        ))}
    </RowList>
  );
}

/** H73 */
export function PendingSections({ items }: { items: PendingItem[] }) {
  const { t } = useLocale();
  return (
    <PageSection prominent title={t("pendingTitle")}>
      {nextPending(items) ? (
        <PendingRows items={items} />
      ) : (
        <EmptyState inline art="done" title={t("onboardingNothingToDo")} />
      )}
    </PageSection>
  );
}
