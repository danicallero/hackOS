"use client";

import type { DiscordReturn } from "@hackos/shared/discord-link";
import type { AccountLinkKind } from "@hackos/shared/social-links";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** The places here that can start a link and are returned to. */
export type AccountLinkReturn = Exclude<DiscordReturn, "app">;

const DISCORD_RETURN_PATHS: Record<AccountLinkReturn, string> = {
  account: "/settings/profile?tab=account",
  "public-profile": "/settings/profile?tab=public",
  onboarding: "/onboarding?step=networking",
};

export type AccountLinkResult = "linked" | "cancelled" | "failed";

export const discordReturnPath = (returnTo: AccountLinkReturn, result: AccountLinkResult) =>
  `${DISCORD_RETURN_PATHS[returnTo]}&discord=${result}`;

/** H18. */
export async function openGithubLink(returnTo: AccountLinkReturn, selectAccount = false) {
  const { url } = await api.post<{ url: string }>("/api/me/github/authorize", {
    returnTo,
    ...(selectAccount ? { selectAccount } : {}),
  });
  window.location.assign(url);
}

/** H43, #935. Without a place it stays on the page of the roles. */
export async function openDiscordLink(returnTo?: AccountLinkReturn) {
  const { url } = await api.post<{ url: string }>("/api/me/discord/connect", { returnTo });
  window.location.assign(url);
}

const RESULTS: Record<
  AccountLinkKind,
  { title: string; messages: Record<AccountLinkResult, MessageKey> }
> = {
  github: {
    title: "GitHub",
    messages: {
      linked: "githubAccountLinked",
      cancelled: "githubLinkCancelled",
      failed: "githubLinkFailed",
    },
  },
  discord: {
    title: "Discord",
    messages: {
      linked: "discordLinked",
      cancelled: "discordRoleCancelled",
      failed: "couldNotLinkDiscord",
    },
  },
};

/** Drops `?github=` and `?discord=` so each is reported once (R003). */
export function useAccountLinkReturn() {
  const { t } = useLocale();
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const [kind, { title, messages }] of Object.entries(RESULTS)) {
      const result = url.searchParams.get(kind);
      if (!result || !Object.hasOwn(messages, result)) continue;
      url.searchParams.delete(kind);
      window.history.replaceState(null, "", url);
      const message = t(messages[result as AccountLinkResult]);
      if (result === "failed") toast.error(message, { compactTitle: title });
      else toast.success(message, { compactTitle: title });
    }
  }, [t]);
}
