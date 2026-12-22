"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import type { ReactNode } from "react";
import { PageSection } from "@/components/common/page-section";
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
    <div className="grid min-w-0 items-start gap-y-(--page-section-gap) lg:grid-cols-[minmax(0,var(--page-width-form))_20rem]">
      <div className="min-w-0 space-y-(--page-section-gap)">{children}</div>
      {(indexed || aside) && (
        <aside
          className={cn(
            "min-w-0 space-y-(--page-section-gap) lg:sticky lg:top-6 lg:ps-12",
            aside ? "max-lg:order-first" : "max-lg:hidden",
          )}
        >
          {aside}
          {indexed && (
            <div className="max-lg:hidden">
              <PageSection prominent title={t("sections")}>
                <ul>
                  {index.map(({ anchor, title, indicator }) => (
                    <li key={anchor}>
                      <PlainButton
                        onClick={() => {
                          const target = document.getElementById(anchor);
                          target?.scrollIntoView({ block: "start" });
                          target?.focus({ preventScroll: true });
                        }}
                        className="row-link flex min-h-control w-[calc(100%+1.25rem)] items-center gap-(--space-related) py-1.5 text-left text-sm"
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
  return (
    <>
      {total > 0 && (
        <span className="sr-only">{t("requiredAnswersProgress", { done, total })}</span>
      )}
      {invalid ? (
        <>
          <span className="sr-only">{t("hasFieldErrors")}</span>
          <WarningCircleIcon aria-hidden="true" className="size-4 shrink-0 text-destructive" />
        </>
      ) : total > 0 && done === total ? (
        <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-primary" weight="bold" />
      ) : (
        total > 0 && (
          <span
            aria-hidden="true"
            className="shrink-0 text-meta text-muted-foreground tabular-nums"
          >
            {done}/{total}
          </span>
        )
      )}
    </>
  );
}
