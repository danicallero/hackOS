"use client";

// docs/ui-standard.md §1 T4: both arrangements are CSS, so nothing flashes while hydrating.

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { type ReactNode, useId } from "react";
import { BackLink } from "@/components/common/back-link";
import { FormRowsVariant } from "@/components/common/form-rows";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface SettingsNavItem {
  id: string;
  label: string;
  href: string;
}

export interface SettingsNavGroup {
  id: string;
  label?: string;
  items: SettingsNavItem[];
}

export function SettingsNav({
  label,
  groups,
  current,
  className,
}: {
  label: string;
  groups: SettingsNavGroup[];
  /** Null on the index. */
  current: string | null;
  className?: string;
}) {
  const showGroupLabels = groups.length > 1;
  return (
    <nav aria-label={label} className={cn("min-w-0", className)}>
      <div className="space-y-(--page-section-gap)">
        {groups.map((group) => (
          <SettingsNavSection
            key={group.id}
            label={showGroupLabels ? group.label : undefined}
            items={group.items}
            current={current}
          />
        ))}
      </div>
    </nav>
  );
}

function SettingsNavSection({
  label,
  items,
  current,
}: {
  label?: string;
  items: SettingsNavItem[];
  current: string | null;
}) {
  const id = useId();
  return (
    <section aria-labelledby={label ? id : undefined}>
      {label && (
        <h2
          id={id}
          className="mb-1 font-semibold text-muted-foreground text-xs uppercase tracking-[0.04em] max-lg:mb-2"
        >
          {label}
        </h2>
      )}
      <ul className="max-lg:divide-y max-lg:divide-border/60 max-lg:border-y">
        {items.map((item) => {
          const isCurrent = item.id === current;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "flex min-w-0 items-center gap-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
                  "max-lg:min-h-12",
                  "lg:min-h-8 lg:rounded-control lg:px-2 lg:hover:bg-accent",
                  isCurrent && "lg:bg-accent lg:font-medium",
                )}
              >
                <span className="min-w-0 flex-1">{item.label}</span>
                <CaretRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground lg:hidden"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** With a single section the navigation is omitted. */
export function SettingsLayout({
  title,
  back,
  navLabel,
  groups,
  active,
  indexHref,
  primaryAction,
  wide = false,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  navLabel?: string;
  groups: SettingsNavGroup[];
  /** Null shows the index below lg and the first section from lg. */
  active: string | null;
  indexHref: string;
  primaryAction?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const items = groups.flatMap((group) => group.items);
  const shown = active ?? items[0]?.id ?? null;
  const section = items.find((item) => item.id === shown);
  const withNav = items.length > 1;
  const onIndex = withNav && active === null;

  const indexBack = withNav && active !== null && (
    <BackLink href={indexHref} label={title} className="lg:hidden" />
  );
  const pageBack = back && (
    <BackLink href={back.href} label={back.label} className={cn(indexBack && "max-lg:hidden")} />
  );

  return (
    <PageLayout width={wide ? "workspace" : "content"}>
      <PageHeader
        title={title}
        narrowTitle={withNav && active !== null ? section?.label : undefined}
        context={
          indexBack || pageBack ? (
            <>
              {indexBack}
              {pageBack}
            </>
          ) : undefined
        }
        primaryAction={primaryAction}
      />
      <div
        className={cn(
          "grid min-w-0 gap-(--page-section-gap)",
          withNav && "lg:grid-cols-[13.75rem_minmax(0,1fr)]",
        )}
      >
        {withNav && (
          <SettingsNav
            label={navLabel ?? t("sections")}
            groups={groups}
            current={shown}
            className={cn("lg:sticky lg:top-6 lg:self-start", !onIndex && "max-lg:hidden")}
          />
        )}
        <div
          data-settings-content=""
          className={cn(
            "@container/settings min-w-0",
            !wide && "max-w-200",
            onIndex && "max-lg:hidden",
          )}
        >
          <FormRowsVariant value="settings">
            {section && withNav && <h2 className="sr-only max-lg:hidden">{section.label}</h2>}
            {children}
          </FormRowsVariant>
        </div>
      </div>
    </PageLayout>
  );
}

export function AnnotatedSection({
  title,
  description,
  className,
  children,
}: {
  title?: ReactNode;
  description?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      data-enter=""
      className={cn(
        "grid min-w-0 gap-3 border-t pt-(--page-section-gap) first:border-t-0 first:pt-0",
        "@[50rem]/settings:grid-cols-[15rem_minmax(0,33rem)] @[50rem]/settings:gap-(--page-section-gap)",
        className,
      )}
    >
      {title ? (
        <div className="min-w-0 space-y-1 @[50rem]/settings:pt-2">
          <h3 id={id} className="font-semibold text-sm text-balance">
            {title}
          </h3>
          {description && (
            <p className="text-muted-foreground text-sm text-pretty">{description}</p>
          )}
        </div>
      ) : null}
      <div className={cn("min-w-0 space-y-4", !title && "@[50rem]/settings:col-span-2 max-w-132")}>
        {children}
      </div>
    </section>
  );
}

export function SettingsSections({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("space-y-(--page-section-gap)", className)}>{children}</div>;
}
