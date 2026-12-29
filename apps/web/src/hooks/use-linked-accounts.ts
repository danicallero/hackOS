"use client";

import type { DiscordAccountStatus } from "@hackos/shared/campaigns";
import type { AccountLinkKind } from "@hackos/shared/social-links";
import { useEffect, useState } from "react";
import { useServerResource } from "@/hooks/use-server-resource";
import { type AccountLinkReturn, openDiscordLink, openGithubLink } from "@/lib/account-link";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** H18, H43, #935: an account whose link on the profile comes from signing in to it. */
export interface LinkedAccount {
  kind: AccountLinkKind;
  /** Null while none is linked. */
  linked: { name: string; url: string } | null;
  linking: boolean;
  onLink: () => void;
}

/** The accounts somebody has linked or could link, for the editors of the public profile. */
export function useLinkedAccounts({
  enabled,
  returnTo,
  onLeave,
}: {
  enabled: boolean;
  returnTo: AccountLinkReturn;
  /** Linking leaves the page: keeps what it needs for the return, and says how to drop it. */
  onLeave: () => (() => void) | undefined;
}): { accounts: LinkedAccount[]; isLeaving: boolean } {
  const { t } = useLocale();
  const [linking, setLinking] = useState<AccountLinkKind | null>(null);
  const github = useServerResource(
    ["me-github"],
    (signal) =>
      api.get<{ configured: boolean; login: string | null }>("/api/me/github", { signal }),
    { enabled },
  ).data;
  const discord = useServerResource(
    ["/api/me/discord"],
    (signal) => api.get<DiscordAccountStatus>("/api/me/discord", { signal }),
    { enabled },
  ).data;

  // Coming back can restore this page from the browser's cache, still "leaving".
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => event.persisted && setLinking(null);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function link(kind: AccountLinkKind) {
    setLinking(kind);
    const drop = onLeave();
    try {
      await (kind === "github" ? openGithubLink(returnTo) : openDiscordLink(returnTo));
    } catch (error) {
      drop?.();
      setLinking(null);
      const [message, compactTitle] =
        kind === "github"
          ? ([t("githubLinkFailed"), "GitHub"] as const)
          : ([t("couldNotLinkDiscord"), "Discord"] as const);
      toast.error(apiErrorText(error, t, message), { compactTitle });
    }
  }

  const account = (kind: AccountLinkKind, linked: LinkedAccount["linked"]): LinkedAccount => ({
    kind,
    linked,
    linking: linking === kind,
    onLink: () => void link(kind),
  });
  const accounts: LinkedAccount[] = [];
  if (github?.configured) {
    const { login } = github;
    accounts.push(
      account("github", login ? { name: login, url: `https://github.com/${login}` } : null),
    );
  }
  if (discord?.canLink || discord?.username) {
    const { username, profileUrl } = discord;
    accounts.push(
      account("discord", username && profileUrl ? { name: username, url: profileUrl } : null),
    );
  }
  return { accounts, isLeaving: linking !== null };
}
