"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { EmptyArtKind } from "@/components/common/empty-art";
import { StateColumn } from "@/components/common/state-column";
import { Button } from "@/components/ui/button";
import { useNavVisibility } from "@/hooks/use-nav-visibility";
import { useLocale } from "@/lib/i18n";
import { visibleNavGroups } from "@/lib/nav";
import { routeParent } from "@/lib/route-parent";
import { useSessionContext } from "@/lib/session";

/**
 * A route with nothing to show inside the app shell (not found, no access, failed
 * to load, deleted record): one centred column whose last word is the way back
 * (docs/ui-standard.md §3 States). The illustrated `FullPageError` is only for
 * failures outside the shell.
 */
export function PageState({
  title,
  description,
  back,
  onRetry,
  action,
  art = "warning",
}: {
  title: string;
  description?: string;
  /** Overrides the parent derived from the route, e.g. the tab a record was opened from. */
  back?: { href: string; label: string };
  /** Only when trying again can change the outcome. */
  onRetry?: () => void;
  action?: React.ReactNode;
  art?: EmptyArtKind;
}) {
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
    <StateColumn art={art} title={title} description={description}>
      {onRetry && (
        <Button type="button" onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
      {parent && (
        <Button asChild variant={onRetry || action ? "outline" : "default"}>
          <Link href={parent.href} data-back-link="">
            <ArrowLeftIcon aria-hidden="true" />
            {parent.label ? t("backToParent", { name: parent.label }) : t("backToHome")}
          </Link>
        </Button>
      )}
      {action}
    </StateColumn>
  );
}
