"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import Link from "next/link";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";

type Look = Pick<
  ComponentProps<typeof Button>,
  "variant" | "size" | "flush" | "iconOnly" | "loading" | "disabled" | "className"
>;
type Destination = Omit<ComponentProps<typeof Link>, "target" | "rel" | "className"> & {
  /** Drawn after the text and said to screen readers. */
  newTab?: boolean;
  /** Loads the page from scratch, for one that reads its data only once. */
  reload?: boolean;
};

/** Next's router would swallow files the API serves, other sites and in-page anchors. */
const isAppRoute = (href: Destination["href"]) =>
  typeof href !== "string" || (href.startsWith("/") && !href.startsWith("/api/"));

function Target({ href, newTab, reload, ...anchor }: Destination) {
  if (!newTab && !reload && isAppRoute(href)) return <Link href={href} {...anchor} />;
  return (
    <a
      {...anchor}
      href={href as string}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    />
  );
}

/** Somewhere to go that looks like a button. An action is `Button`. */
export function LinkButton({
  variant,
  size,
  flush,
  iconOnly,
  loading,
  disabled,
  className,
  title,
  "aria-label": label,
  children,
  ...destination
}: Look & Destination) {
  const { t } = useLocale();
  const leaves = destination.newTab ? ` ${t("opensInNewTab")}` : "";
  return (
    <Button
      asChild
      variant={variant}
      size={size}
      flush={flush}
      iconOnly={iconOnly}
      loading={loading}
      disabled={disabled}
      className={className}
      title={title ?? label}
    >
      <Target {...destination} aria-label={label && `${label}${leaves}`}>
        {children}
        {!label && leaves && (
          <>
            <ArrowSquareOutIcon aria-hidden="true" />
            <span className="sr-only">{leaves}</span>
          </>
        )}
      </Target>
    </Button>
  );
}

export function LinkIconButton({
  label,
  variant,
  size,
  flush,
  loading,
  disabled,
  className,
  ...destination
}: Omit<Look, "iconOnly"> & Omit<Destination, "aria-label"> & { label: string }) {
  const { t } = useLocale();
  return (
    <IconButton
      asChild
      label={destination.newTab ? `${label} ${t("opensInNewTab")}` : label}
      variant={variant}
      size={size}
      flush={flush}
      loading={loading}
      disabled={disabled}
      className={className}
      title={destination.title ?? label}
    >
      <Target {...destination} />
    </IconButton>
  );
}
