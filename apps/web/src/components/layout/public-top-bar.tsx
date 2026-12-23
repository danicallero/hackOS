"use client";

import { HouseIcon } from "@phosphor-icons/react/dist/csr/House";
import { SignInIcon } from "@phosphor-icons/react/dist/csr/SignIn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Brand } from "@/components/common/brand";
import { LanguageSelect } from "@/components/common/language-select";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { SkipLink } from "@/components/layout/skip-link";
import { LinkButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

const HEADER_HEIGHT_PROPERTY = "--public-header-height";

/**
 * H55: publishes the bar's current height for anchor scroll offsets. The observer
 * below reports a resize only at the next rendering update, so anything scrolling
 * in response to input calls this first to avoid a stale offset (#1504).
 */
export function syncPublicHeaderHeight() {
  const header = document.querySelector("[data-public-top-bar]");
  if (!header) return;
  document.documentElement.style.setProperty(
    HEADER_HEIGHT_PROPERTY,
    `${header.getBoundingClientRect().height}px`,
  );
}

/** Pages never title themselves here: the event name belongs in content. */
export function PublicTopBar({
  access = true,
  wide = false,
}: {
  access?: boolean;
  /** Follows a page laid out to the wide container, so their edges meet. */
  wide?: boolean;
}) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const pathname = usePathname();
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = header.current;
    if (!element) return;
    syncPublicHeaderHeight();
    const observer = new ResizeObserver(syncPublicHeaderHeight);
    observer.observe(element);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty(HEADER_HEIGHT_PROPERTY);
    };
  }, []);
  return (
    <header
      ref={header}
      data-public-top-bar
      className="bg-background/50 sticky top-0 z-nav shrink-0 border-b border-border/40 backdrop-blur-xl supports-[backdrop-filter]:bg-background/40"
    >
      <SkipLink />
      <div
        className={cn(
          "mx-auto flex min-h-16 w-full flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6",
          wide ? "max-w-screen-2xl" : "max-w-7xl",
        )}
      >
        <Link
          href="/"
          aria-label={`hackOS — ${t("backHome")}`}
          className="focus-visible:ring-ring/50 max-w-full rounded-control outline-none focus-visible:ring-[3px]"
        >
          <Brand className="max-w-full flex-wrap" />
        </Link>
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 sm:gap-3">
          {access && status !== "loading" && (
            <LinkButton
              // The landing has its own primary action.
              variant={pathname === "/" && status !== "authenticated" ? "outline" : "default"}
              className="max-sm:px-2.5"
              href={
                status === "authenticated"
                  ? "/event"
                  : pathname === "/"
                    ? "/login"
                    : withReturnPath("/login", pathname)
              }
            >
              {status === "authenticated" ? (
                <>
                  <HouseIcon aria-hidden="true" className="size-4 sm:hidden" />
                  <span className="max-sm:sr-only">{t("goToApp")}</span>
                </>
              ) : (
                <>
                  <SignInIcon aria-hidden="true" className="size-4 sm:hidden" />
                  <span className="max-sm:sr-only">{t("logIn")}</span>
                </>
              )}
            </LinkButton>
          )}
          <LanguageSelect />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
