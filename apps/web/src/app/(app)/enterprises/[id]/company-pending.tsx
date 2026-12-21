"use client";

import { EmptyState } from "@/components/common/empty-state";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { textForDisplay } from "@/lib/challenges";
import { deadlineText, type PendingItem } from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";

/**
 * H73: one section per thing the company prepares, each row saying what is
 * left or how it stands and linking to where to do it.
 */
export function PendingSections({ items }: { items: PendingItem[] }) {
  const { t, language } = useLocale();
  const rows = items.filter((item) => !item.done);
  return (
    <PageSection prominent title={t("pendingTitle")}>
      {rows.length === 0 ? (
        <EmptyState inline title={t("onboardingNothingToDo")} />
      ) : (
        <RowList>
          {rows.map((item) => {
            const status = t(item.status, item.statusVars);
            const name =
              "text" in item.name
                ? textForDisplay(item.name.text, language) || t("untitledChallenge")
                : t(item.name.key);
            return (
              <PageRow
                key={item.key}
                href={item.href}
                title={name}
                subtitle={status}
                trailing={deadlineText(item.dueDate, t, language)}
              />
            );
          })}
        </RowList>
      )}
    </PageSection>
  );
}
