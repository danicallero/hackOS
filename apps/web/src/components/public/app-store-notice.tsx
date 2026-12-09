"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { Button } from "@/components/ui/button";
import { IOS_APP_STORE_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

const DISMISSED_KEY = "hackos.app-store-notice.dismissed";

/** iPhone, iPod and iPad, including the iPad that sends a desktop Safari user agent. */
export function isIosVisitor(userAgent: string, platform: string, touchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && touchPoints > 1);
}

/**
 * Offers the App Store page on the landing page to iOS visitors who arrive
 * without a referrer: from the app (older builds' update screen opens this
 * site), a bookmark or a QR code. Dismissed for the session.
 */
export function AppStoreNotice() {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!IOS_APP_STORE_URL || document.referrer !== "") return;
    if (window.sessionStorage.getItem(DISMISSED_KEY) === "true") return;
    setVisible(isIosVisitor(navigator.userAgent, navigator.platform, navigator.maxTouchPoints));
  }, []);

  if (!visible || !IOS_APP_STORE_URL) return null;
  return (
    <aside className="bg-secondary border-b">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 sm:px-6">
        <p className="min-w-0 flex-1 text-pretty text-sm">{t("appStoreNotice")}</p>
        <Button size="sm" asChild>
          <a href={IOS_APP_STORE_URL}>{t("openAppStore")}</a>
        </Button>
        <IconButton
          label={t("dismiss")}
          size="icon-lg"
          variant="ghost"
          onClick={() => {
            window.sessionStorage.setItem(DISMISSED_KEY, "true");
            setVisible(false);
          }}
        >
          <XIcon aria-hidden="true" className="size-4" />
        </IconButton>
      </div>
    </aside>
  );
}
