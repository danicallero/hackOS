"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import type { ReactNode } from "react";
import { PageSection } from "@/components/common/page-section";
import { PartOfTotal } from "@/components/common/part-of-total";
import { PlainButton } from "@/components/common/plain-button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** H11, H12, H20: a long form is one column, with an index of its sections beside it. */
export function FormColumns({
  index,
  aside,
  children,
}: {
  index: { anchor: string; title: string; indicator?: ReactNode }[];
  /** Goes over the index, and before the form on a phone. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const indexed = index.length > 1;
  return (
    <div className="grid min-w-0 items-start gap-x-(--column-gap) gap-y-(--space-within-section) lg:grid-cols-[minmax(0,var(--page-width-form))_18rem]">
      <div className="min-w-0 space-y-(--space-within-section)">{children}</div>
      {(indexed || aside) && (
        <aside
          className={cn(
            "min-w-0 space-y-(--space-within-section) lg:sticky lg:top-[calc(var(--sticky-top-offset)+1.5rem)]",
            aside ? "max-lg:order-first" : "max-lg:hidden",
          )}
        >
          {aside}
          {indexed && (
            <div className="max-lg:hidden">
              <PageSection prominent title={t("sections")}>
                <ul>
                  {index.map(({ anchor, title, indicator }) => (
                    <li key={anchor} className="list-row rounded-control">
                      <PlainButton
                        onClick={() => {
                          const target = document.getElementById(anchor);
                          target?.scrollIntoView({ block: "start" });
                          target?.focus({ preventScroll: true });
                        }}
                        className="row-target flex min-h-control w-full items-center gap-(--space-related) py-1.5 text-left text-sm"
                      >
                        <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
                        {indicator}
                      </PlainButton>
                    </li>
                  ))}
                </ul>
              </PageSection>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}

export function SectionProgress({
  done,
  total,
  invalid,
}: {
  done: number;
  total: number;
  invalid: boolean;
}) {
  const { t } = useLocale();
  const label = t("requiredAnswersProgress", { done, total });
  return (
    <>
      {total > 0 && (invalid || done === total) && <span className="sr-only">{label}</span>}
      {invalid ? (
        <>
          <span className="sr-only">{t("hasFieldErrors")}</span>
          <WarningCircleIcon aria-hidden="true" className="size-4 shrink-0 text-destructive" />
        </>
      ) : total > 0 && done === total ? (
        <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-primary" weight="bold" />
      ) : (
        total > 0 && (
          <PartOfTotal part={done} total={total} label={label} className="type-meta shrink-0" />
        )
      )}
    </>
  );
}
