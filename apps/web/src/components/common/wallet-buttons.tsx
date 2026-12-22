"use client";

import { useEffect, useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { Spinner } from "@/components/common/spinner";
import { api } from "@/lib/api";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Apple ships no Galician badge, so "gl" falls back to the Spanish artwork. */
const APPLE_WALLET_BADGE_BY_LOCALE: Record<string, string> = {
  es: "/wallet-badges/apple-wallet-badge-es.svg",
  gl: "/wallet-badges/apple-wallet-badge-es.svg",
  en: "/wallet-badges/apple-wallet-badge-en.svg",
};

const GOOGLE_WALLET_BUTTON_BY_LOCALE: Record<string, string> = {
  es: "/wallet-badges/google-wallet-button-es.svg",
  gl: "/wallet-badges/google-wallet-button-es.svg",
  en: "/wallet-badges/google-wallet-button-en.svg",
};

export type WalletPurpose = "ticket" | "badge";

interface WalletButtonsProps {
  purpose: WalletPurpose;
  /**
   * Scoped wallet token from the acceptance-email confirm (issue #369). The scoped routes send no
   * cookies, so the pass is the token holder's, not whoever is signed in on this browser.
   */
  accessToken?: string;
  className?: string;
}

export function WalletButtons({ purpose, accessToken, className }: WalletButtonsProps) {
  const { t, language } = useLocale();
  const appleBadgeSrc = APPLE_WALLET_BADGE_BY_LOCALE[language] ?? APPLE_WALLET_BADGE_BY_LOCALE.en;
  const googleButtonSrc =
    GOOGLE_WALLET_BUTTON_BY_LOCALE[language] ?? GOOGLE_WALLET_BUTTON_BY_LOCALE.en;
  const [googleLoading, setGoogleLoading] = useState(false);
  const handledEmailAction = useRef(false);

  useEffect(() => {
    // H28/H52: email buttons return through login to the authenticated wallet.
    // Consume the action once, so returning from Wallet does not reopen it.
    if (handledEmailAction.current || accessToken || purpose !== "ticket") return;
    const url = new URL(window.location.href);
    // /wallet redirects to the profile's Wallet section with `add` intact.
    if (url.pathname !== "/settings/profile" || url.searchParams.get("tab") !== "wallet") return;
    const action = url.searchParams.get("add");
    if (action !== "apple" && action !== "google") return;
    handledEmailAction.current = true;
    url.searchParams.delete("add");
    window.history.replaceState(window.history.state, "", url);
    if (action === "apple") {
      window.location.assign(`${API_URL}/api/me/wallet/apple/ticket.pkpass`);
    } else {
      void logisticsApi
        .googleWalletSaveUrl("ticket")
        .then(({ saveUrl }) => {
          window.location.assign(saveUrl);
        })
        .catch(() => {
          toast.error(t("walletGoogleSaveFailed"), t("toastWalletSettings"));
        });
    }
  }, [accessToken, purpose, t]);

  const appleHref = accessToken
    ? `${API_URL}/api/wallet/scoped/apple/${purpose}.pkpass?token=${encodeURIComponent(accessToken)}`
    : `${API_URL}/api/me/wallet/apple/${purpose}.pkpass`;

  async function openGoogleWallet() {
    setGoogleLoading(true);
    try {
      const { saveUrl } = accessToken
        ? await scopedGoogleSaveUrl(purpose, accessToken)
        : await logisticsApi.googleWalletSaveUrl(purpose);
      window.open(saveUrl, "_blank", "noopener,noreferrer");
    } catch {
      toast.error(t("walletGoogleSaveFailed"), t("toastWalletSettings"));
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <a href={appleHref} className="button-interaction inline-flex w-fit rounded-control">
        {/* biome-ignore lint/performance/noImgElement: official Apple badge, must not be re-processed by next/image */}
        <img src={appleBadgeSrc} alt={t("addToAppleWallet")} className="h-12 w-auto" />
      </a>

      <PlainButton
        type="button"
        className="button-interaction inline-flex w-fit rounded-control disabled:cursor-not-allowed disabled:opacity-50"
        disabled={googleLoading}
        aria-busy={googleLoading}
        onClick={() => void openGoogleWallet()}
      >
        {/* biome-ignore lint/performance/noImgElement: official Google button, must not be re-processed by next/image */}
        <img src={googleButtonSrc} alt={t("addToGoogleWallet")} className="h-12 w-auto" />
        {googleLoading && <Spinner className="ml-2" />}
      </PlainButton>
    </div>
  );
}

/** No session cookie may go out with a scoped token (issue #369). */
function scopedGoogleSaveUrl(purpose: WalletPurpose, token: string): Promise<{ saveUrl: string }> {
  return api.get<{ saveUrl: string }>(`/api/wallet/scoped/google/${purpose}`, {
    query: { token },
    credentials: "omit",
  });
}
