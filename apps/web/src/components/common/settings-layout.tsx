"use client";

// docs/ui-standard.md §1 T4: one settings template. From lg up the section
// navigation stays beside the open section; below it the navigation is the
// page (an index) and each section opens on its own with a way back. Both
// arrangements are CSS, so nothing flashes between them while hydrating.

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
  /** Omitted for a page whose sections need no grouping. */
  label?: string;
  items: SettingsNavItem[];
}

/** The sections of one settings page, grouped; the current one is marked from lg up. */
export function SettingsNav({
  label,
  groups,
  current,
  className,
}: {
  label: string;
  groups: SettingsNavGroup[];
  /** The section shown beside the navigation; null on the index. */
  current: string | null;
  className?: string;
}) {
  const showGroupLabels = groups.length > 1;
  return (
    <nav aria-label={label} className={cn("min-w-0", className)}>
      <div className="space-y-6 lg:space-y-5">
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
                  // Index rows on narrow screens; quiet 32 px entries beside the section on wide ones.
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

/**
 * A settings page: header, section navigation and the open section. With a
 * single section the navigation is omitted and the section fills the column.
 */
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
  /** The object these settings belong to (its gear's way back). */
  back?: { href: string; label: string };
  navLabel?: string;
  groups: SettingsNavGroup[];
  /** The requested section; null shows the index below lg and the first section from lg. */
  active: string | null;
  /** The index's URL, where a narrow section page returns. */
  indexHref: string;
  primaryAction?: ReactNode;
  wide?: boolean;
  /** The section to show: the requested one, else the first. */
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
      <div className={cn("grid min-w-0 gap-8", withNav && "lg:grid-cols-[13.75rem_minmax(0,1fr)]")}>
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
            {section && withNav && (
              <h2
                className={cn(
                  "mb-6 flex min-h-8 items-center font-semibold text-base",
                  active !== null && "max-lg:sr-only",
                )}
              >
                {section.label}
              </h2>
            )}
            {children}
          </FormRowsVariant>
        </div>
      </div>
    </PageLayout>
  );
}

/**
 * One part of a settings section: an optional annotation (240 px) beside its
 * fields (528 px), stacked where the column is narrower than both.
 */
export function AnnotatedSection({
  title,
  description,
  className,
  children,
}: {
  title?: ReactNode;
  /** Only when the purpose is not obvious from the title. */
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
        "grid min-w-0 gap-3 border-t pt-6 first:border-t-0 first:pt-0",
        "@[50rem]/settings:grid-cols-[15rem_minmax(0,33rem)] @[50rem]/settings:gap-8",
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

/** The sections of one settings page, separated by a hairline each. */
export function SettingsSections({ children }: { children: ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}
