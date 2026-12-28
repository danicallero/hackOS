"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { usePathname } from "next/navigation";
import type { EmptyArtKind } from "@/components/common/empty-art";
import { RetryButton, type RetryProps } from "@/components/common/retry-button";
import { StateColumn } from "@/components/common/state-column";
import { LinkButton } from "@/components/ui/link-button";
import { useNavVisibility } from "@/hooks/use-nav-visibility";
import { canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { visibleNavGroups } from "@/lib/nav";
import { routeParent } from "@/lib/route-parent";
import { useSessionContext } from "@/lib/session";

/** docs/design/ui-standard.md §3 States: `FullPageError` is only for failures outside the shell. */
export function PageState<E = unknown>({
  title,
  description,
  back,
  error,
  onRetry,
  retrying,
  action,
  art = "unplugged",
  artVariant,
}: RetryProps<E> & {
  title: string;
  description?: string;
  /** Overrides the parent derived from the route, e.g. the tab a record was opened from. */
  back?: { href: string; label: string };
  action?: React.ReactNode;
  art?: EmptyArtKind;
  artVariant?: number;
}) {
  const retry = onRetry && canRetry(error) ? onRetry : undefined;
  const { t } = useLocale();
  const pathname = usePathname();
  const isVisible = useNavVisibility();
  const { status } = useSessionContext();
  const home = status === "authenticated" ? "/event" : "/";
  const derived = routeParent(
    pathname,
    visibleNavGroups(isVisible).flatMap((group) => group.items),
  );
  const parent =
    back ??
    (derived
      ? { href: derived.href, label: t(derived.title) }
      : pathname === home
        ? null
        : { href: home, label: null });
  return (
    <StateColumn art={art} artVariant={artVariant} title={title} description={description}>
      {retry && <RetryButton variant="default" onRetry={retry} retrying={retrying} />}
      {parent && (
        <LinkButton
          variant={retry || action ? "outline" : "default"}
          href={parent.href}
          data-back-link=""
        >
          <ArrowLeftIcon aria-hidden="true" />
          {parent.label ? t("backToParent", { name: parent.label }) : t("backHome")}
        </LinkButton>
      )}
      {action}
    </StateColumn>
  );
}
