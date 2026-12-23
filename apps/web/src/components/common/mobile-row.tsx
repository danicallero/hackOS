"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { PlainButton } from "@/components/common/plain-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// An icon would otherwise be the baseline of its fact, and the facts of a row would not line up.
const ICON_FACTS =
  "[&>span:not([data-tone])]:items-baseline [&>span:not([data-tone])>svg]:self-center";

const FACTS = cn(
  "flex flex-wrap items-baseline gap-x-3 gap-y-1 type-meta wrap-anywhere [&_[data-tone]]:text-xs",
  ICON_FACTS,
);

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
  /** For the menu's accessible name. */
  name: string;
  actions?: RowAction[];
  control?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="flex items-start gap-3 px-1 py-2.5">
      {leading && <div className="flex h-9 shrink-0 items-center">{leading}</div>}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 type-subheading wrap-anywhere">{title}</div>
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

export function MobileLinkRow({
  title,
  control,
  leading,
  children,
  ...target
}: {
  title: React.ReactNode;
  leading?: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
} & ({ href: string } | { onOpen: () => void })) {
  const className =
    "button-interaction flex w-full min-w-0 items-center justify-between gap-3 px-1 py-2.5 text-left";
  const content = (
    <>
      {leading && <div className="flex h-9 shrink-0 items-center self-start">{leading}</div>}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="type-subheading wrap-anywhere">{title}</div>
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

/** The labelled values of a phone row, wrapped along its line. */
export function MobileFacts({
  items,
  className,
}: {
  items: readonly { id: string; label: React.ReactNode; value: React.ReactNode }[];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-foreground text-xs",
        className,
      )}
    >
      {items.map(({ id, label, value }) => (
        <div key={id} className="flex max-w-full items-baseline gap-1 wrap-anywhere">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
