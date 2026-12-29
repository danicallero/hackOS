import type { AccountLinkKind } from "@hackos/shared/social-links";
import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-reason";
import { SOCIAL_NAMES } from "@/lib/directory";
import { fetchDiscordAccount, linkDiscordAccount, unlinkDiscordAccount } from "@/lib/discord";
import { fetchGithubAccount, linkGithubAccount, unlinkGithubAccount } from "@/lib/github";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { useRead } from "@/lib/use-read";

/** #934, #935: an account whose link on the card comes from signing in to it. */
export interface LinkedAccount {
  kind: AccountLinkKind;
  /** Null while none is linked. */
  linked: { name: string; url: string } | null;
  /** `selectAccount` lets them pick another account. */
  onLink: (selectAccount: boolean) => void;
  onUnlink: () => void;
  /** While it is being linked or unlinked. */
  busy: boolean;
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
  unlink: () => Promise<unknown>,
  onChanged?: () => void,
) {
  const { t } = useLocale();
  const [found, setFound] = useState<Found>(null);
  const [busy, setBusy] = useState(false);
  const { error, retry } = useRead(read, setFound);

  /** `change` resolves false when they gave up. */
  async function run(change: () => Promise<unknown>, failure: MessageKey) {
    setBusy(true);
    try {
      if ((await change()) === false) return;
      onChanged?.();
      await retry();
    } catch (cause) {
      const message = t(failure, { network: SOCIAL_NAMES[kind] });
      showFailure(cause, apiErrorText(cause, t, message), () => {
        void run(change, failure);
      });
    } finally {
      setBusy(false);
    }
  }
  const onLink = (selectAccount: boolean) =>
    void run(() => link(selectAccount), "networkingAccountLinkError");
  const onUnlink = () => void run(unlink, "networkingAccountUnlinkError");

  const account: LinkedAccount | null = found && {
    ...found,
    kind,
    busy,
    onLink,
    onUnlink,
  };
  return { account, busy, error, retry };
}

/** Read on their own because the card omits them while hidden. */
export function useLinkedAccounts({
  onDiscordChanged,
}: {
  /** The server hides a Discord just linked or unlinked, so an open form must not show it again (#935). */
  onDiscordChanged: () => void;
}) {
  const every = [
    useAccount("github", readGithub, linkGithubAccount, unlinkGithubAccount),
    useAccount("discord", readDiscord, linkDiscordAccount, unlinkDiscordAccount, onDiscordChanged),
  ];
  const failed = every.filter(({ error }) => error);
  return {
    accounts: every.flatMap(({ account }) => account ?? []),
    busy: every.some(({ busy }) => busy),
    error: failed[0]?.error,
    retry: () => {
      for (const { retry } of failed) void retry();
    },
  };
}
