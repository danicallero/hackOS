import type { AccountLinkKind } from "@hackos/shared/social-links";
import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-reason";
import { SOCIAL_NAMES } from "@/lib/directory";
import { fetchDiscordAccount, linkDiscordAccount } from "@/lib/discord";
import { fetchGithubAccount, linkGithubAccount } from "@/lib/github";
import { useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { useRead } from "@/lib/use-read";

/** #934, #935: an account whose link on the card comes from signing in to it. */
export interface LinkedAccount {
  kind: AccountLinkKind;
  /** Null while none is linked. */
  linked: { name: string; url: string } | null;
  /** `selectAccount` lets them pick another account. */
  onLink: (selectAccount: boolean) => void;
  linking: boolean;
}

/** Null while the person can neither link one nor has one. */
type Found = Pick<LinkedAccount, "linked"> | null;

async function readGithub(): Promise<Found> {
  const { configured, login } = await fetchGithubAccount();
  if (!login) return configured ? { linked: null } : null;
  return { linked: { name: login, url: `https://github.com/${login}` } };
}

async function readDiscord(): Promise<Found> {
  const { canLink, username, profileUrl } = await fetchDiscordAccount();
  if (!username || !profileUrl) return canLink ? { linked: null } : null;
  return { linked: { name: username, url: profileUrl } };
}

function useAccount(
  kind: AccountLinkKind,
  read: () => Promise<Found>,
  link: (selectAccount: boolean) => Promise<boolean>,
  onLinked?: () => void,
) {
  const { t } = useLocale();
  const [found, setFound] = useState<Found>(null);
  const [linking, setLinking] = useState(false);
  const { error, retry } = useRead(read, setFound);

  async function onLink(selectAccount: boolean) {
    setLinking(true);
    try {
      if (!(await link(selectAccount))) return;
      onLinked?.();
      await retry();
    } catch (cause) {
      const message = t("networkingAccountLinkError", { network: SOCIAL_NAMES[kind] });
      showFailure(cause, apiErrorText(cause, t, message), () => {
        void onLink(selectAccount);
      });
    } finally {
      setLinking(false);
    }
  }

  const account: LinkedAccount | null = found && {
    ...found,
    kind,
    linking,
    onLink: (selectAccount) => void onLink(selectAccount),
  };
  return { account, linking, error, retry };
}

/** Read on their own because the card omits them while hidden. */
export function useLinkedAccounts({
  onDiscordLinked,
}: {
  /** The server hides a newly linked Discord, so an open form must not show it again (#935). */
  onDiscordLinked: () => void;
}) {
  const every = [
    useAccount("github", readGithub, linkGithubAccount),
    useAccount("discord", readDiscord, linkDiscordAccount, onDiscordLinked),
  ];
  const failed = every.filter(({ error }) => error);
  return {
    accounts: every.flatMap(({ account }) => account ?? []),
    linking: every.some(({ linking }) => linking),
    error: failed[0]?.error,
    retry: () => {
      for (const { retry } of failed) void retry();
    },
  };
}
