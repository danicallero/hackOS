"use client";

import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { textForDisplay } from "@/lib/challenges";
import {
  deadlineText,
  PENDING_GROUP_TITLE,
  type PendingGroup,
  type PendingItem,
} from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";

/**
 * H73: one section per thing the company prepares, each row saying what is
 * left or how it stands and linking to where to do it.
 */
export function PendingSections({ items }: { items: PendingItem[] }) {
  const { t, language } = useLocale();
  const groups = Object.keys(PENDING_GROUP_TITLE) as PendingGroup[];
  return groups.map((group) => {
    const rows = items.filter((item) => item.group === group);
    if (rows.length === 0) return null;
    return (
      <PageSection key={group} prominent title={t(PENDING_GROUP_TITLE[group])}>
        <RowList>
          {rows.map((item) => {
            const status = t(item.status, item.statusVars);
            // A row without its own name is already named by the section heading.
            const name =
              "text" in item.name
                ? textForDisplay(item.name.text, language) || t("untitledChallenge")
                : null;
            return (
              <PageRow
                key={item.key}
                href={item.href}
                title={name ?? status}
                subtitle={name ? status : undefined}
                trailing={deadlineText(item.dueDate, t, language)}
              />
            );
          })}
        </RowList>
      </PageSection>
    );
  });
}
