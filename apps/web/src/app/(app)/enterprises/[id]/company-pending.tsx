"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleDashedIcon } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import Link from "next/link";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { textForDisplay } from "@/lib/challenges";
import { deadlineText, eventToday, isOverdue, type PendingItem } from "@/lib/company-pending";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { RecordChange } from "./company-data";

/** H73: what the company still has to do, each with where to do it; one line once nothing is left. */
export function PendingSection({ items }: { items: PendingItem[] | null }) {
  const { t, language } = useLocale();
  if (!items) return null;
  const pending = items.filter((item) => !item.done);
  const today = eventToday();
  return (
    <PageSection prominent title={t("pendingTitle")}>
      {pending.length === 0 ? (
        <p className="flex items-center gap-2 py-2 text-sm">
          <CheckCircleIcon aria-hidden="true" weight="fill" className="size-5 text-success" />
          {t("pendingNothing")}
        </p>
      ) : (
        <RowList>
          {pending.map((item) => {
            const overdue = isOverdue(item.dueDate, today);
            const Icon = overdue ? WarningCircleIcon : CircleDashedIcon;
            return (
              <PageRow
                key={item.key}
                href={item.href}
                leading={
                  <Icon
                    aria-hidden="true"
                    weight={overdue ? "fill" : "regular"}
                    className={cn(
                      "size-5 shrink-0",
                      overdue ? "text-destructive" : "text-muted-foreground",
                    )}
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
      )}
    </PageSection>
  );
}

/** Who last changed a record and when, opening its history where it has one (H74). */
export function LastChange({
  change,
  href,
  className,
}: {
  change: RecordChange | undefined | null;
  href?: string;
  className?: string;
}) {
  const { t, language } = useLocale();
  if (!change) return null;
  const date = formatEventDate(change.at, language, "dayMonthTime");
  const text = change.editor
    ? t("lastChangeBy", { name: change.editor.name, date })
    : t("lastChangeAt", { date });
  const style = cn("text-sm text-muted-foreground", className);
  return href ? (
    <Link href={href} className={cn(style, "block w-fit underline-offset-4 hover:underline")}>
      {text}
    </Link>
  ) : (
    <p className={style}>{text}</p>
  );
}
