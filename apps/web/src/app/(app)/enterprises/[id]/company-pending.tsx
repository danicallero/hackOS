"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { textForDisplay } from "@/lib/challenges";
import { deadlineText, type PendingItem } from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";
import { TONE_ICON } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * H73: everything the company prepares, each with where to do it: what is left
 * first, nearest deadline first, then what is done.
 */
export function PendingSection({ items }: { items: PendingItem[] | null }) {
  const { t, language } = useLocale();
  if (!items) return null;
  return (
    <PageSection prominent title={t("beforeEventTitle")}>
      <RowList>
        {items.map((item) => {
          const Icon = item.done ? CheckCircleIcon : CircleIcon;
          return (
            <PageRow
              key={item.key}
              href={item.href}
              leading={
                <Icon
                  role="img"
                  aria-label={t(item.done ? "done" : "pendingTitle")}
                  weight={item.done ? "fill" : "regular"}
                  className={cn("size-5 shrink-0", TONE_ICON[item.done ? "success" : "neutral"])}
                />
              }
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
    </PageSection>
  );
}
