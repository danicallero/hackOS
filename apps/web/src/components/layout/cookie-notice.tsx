"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { overlayVariants } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { readLocal, writeLocal } from "@/lib/local-storage";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "hackos.cookie-notice.dismissed";
const NOTICE_MARGIN_PX = 16;

function subscribeToDismissal(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

/** Without storage the notice still closes, until the page reloads. */
let dismissedUnsaved = false;

function getDismissalSnapshot() {
  return dismissedUnsaved || readLocal(STORAGE_KEY) === "true";
}

// The server cannot read the preference, so it renders nothing: returning users
// who dismissed the notice never see it flash and take the reserved space back (H72).
function getServerDismissalSnapshot() {
  return true;
}

export function CookieNotice() {
  const { t } = useLocale();
  const isDismissed = useSyncExternalStore(
    subscribeToDismissal,
    getDismissalSnapshot,
    getServerDismissalSnapshot,
  );

  const asideRef = useRef<HTMLElement>(null);

  // The notice floats over the viewport, so it publishes its footprint and the
  // page reserves that much bottom space: primary actions stay reachable (#1179).
  useEffect(() => {
    const node = asideRef.current;
    if (isDismissed || !node) return;
    const root = document.documentElement;
    const publish = () =>
      root.style.setProperty(
        "--cookie-notice-inset",
        `${Math.ceil(node.getBoundingClientRect().height + NOTICE_MARGIN_PX * 2)}px`,
      );
    publish();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--cookie-notice-inset");
    };
  }, [isDismissed]);

  function dismiss() {
    if (!writeLocal(STORAGE_KEY, "true")) dismissedUnsaved = true;
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: "true" }));
  }

  if (isDismissed) {
    return null;
  }

  return (
    <aside
      ref={asideRef}
      aria-labelledby="cookie-notice-title"
      className={cn(
        overlayVariants({ elevation: "floating" }),
        "fixed z-overlay w-[calc(100vw-2rem)] max-w-2xl overflow-hidden",
      )}
      style={{
        bottom: "max(1rem, env(safe-area-inset-bottom))",
        right: "max(1rem, env(safe-area-inset-right))",
      }}
    >
      {/* Separate grid tracks so long localized text cannot cover the close control (#676). */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="col-start-1 row-start-1 min-w-0 wrap-break-word sm:col-start-2">
          <h2 id="cookie-notice-title" className="type-subheading text-balance">
            {t("cookieNoticeTitle")}
          </h2>
          <p className="mt-1.5 text-pretty type-meta sm:text-sm">{t("cookieNoticeBody")}</p>
          <p className="mt-1.5 text-pretty type-meta sm:text-sm whitespace-pre-line">
            <Image
              alt=""
              aria-hidden="true"
              className="float-right ml-3 -mr-12 mb-1 w-20 -scale-x-100 sm:hidden"
              height={410}
              src="/ursula-cookie.png"
              width={603}
            />
            {t("cookieNoticeJoke")}
          </p>
          <p className="mt-2 text-xs sm:text-sm">
            <Link className="font-medium underline underline-offset-4" href="/privacy">
              {t("cookieNoticePrivacyLink")}
            </Link>
          </p>
        </div>

        <IconButton
          label={t("dismissCookieNotice")}
          className="text-muted-foreground hover:bg-accent hover:text-foreground col-start-2 row-start-1 shrink-0 sm:col-start-3"
          onClick={dismiss}
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden="true" />
        </IconButton>

        <Image
          alt=""
          aria-hidden="true"
          className="hidden max-w-none self-end sm:col-start-1 sm:row-start-1 sm:block sm:w-28"
          height={410}
          priority
          src="/ursula-cookie.png"
          width={603}
        />
      </div>
    </aside>
  );
}
