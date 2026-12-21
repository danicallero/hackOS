"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { PlainButton } from "@/components/common/plain-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { useLocale } from "@/lib/i18n";

const FACTS =
  "text-muted-foreground flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs wrap-anywhere [&_[data-tone]]:text-xs";

/** A management table's row on a phone: the record and its menu, then its facts on one wrapping line. */
export function MobileRow({
  title,
  name,
  actions = [],
  control,
  leading,
  trailing,
  children,
}: {
  title: React.ReactNode;
  /** Plain text of the record, for the menu's accessible name. */
  name: string;
  actions?: RowAction[];
  /** The row's one direct control, e.g. a switch or a labelled button. */
  control?: React.ReactNode;
  /** The record's logo or avatar; the facts line up with the title beside it. */
  leading?: React.ReactNode;
  /** After the menu, e.g. a drag handle. */
  trailing?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="flex items-start gap-3 px-1 py-2.5">
      {leading && <div className="flex h-9 shrink-0 items-center">{leading}</div>}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 text-sm font-semibold wrap-anywhere">{title}</div>
          <div className="flex shrink-0 items-center gap-1">
            {control}
            {actions.length > 0 && (
              <RowActions menuOnly menuLabel={t("rowActionsAria", { name })} actions={actions} />
            )}
            {trailing}
          </div>
        </div>
        {children && <div className={FACTS}>{children}</div>}
      </div>
    </div>
  );
}

/** The same row when the whole of it opens the record. */
export function MobileLinkRow({
  title,
  control,
  children,
  ...target
}: {
  title: React.ReactNode;
  /** One direct control beside the row's own target, e.g. copy. */
  control?: React.ReactNode;
  children?: React.ReactNode;
} & ({ href: string } | { onOpen: () => void })) {
  const className =
    "button-interaction flex w-full min-w-0 items-center justify-between gap-2 px-1 py-2.5 text-left";
  const content = (
    <>
      <div className="min-w-0 space-y-1">
        <div className="text-sm font-semibold wrap-anywhere">{title}</div>
        {children && <div className={FACTS}>{children}</div>}
      </div>
      <CaretRightIcon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
    </>
  );
  const row =
    "href" in target ? (
      <Link href={target.href} className={className}>
        {content}
      </Link>
    ) : (
      <PlainButton type="button" onClick={target.onOpen} className={className}>
        {content}
      </PlainButton>
    );
  return control ? (
    <div className="flex items-center gap-1">
      {row}
      {control}
    </div>
  ) : (
    row
  );
}
