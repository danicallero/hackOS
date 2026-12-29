"use client";

import type { DiscordAccountStatus } from "@hackos/shared/campaigns";
import { DiscordLogoIcon } from "@phosphor-icons/react/dist/csr/DiscordLogo";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useServerResource } from "@/hooks/use-server-resource";
import { openDiscordLink } from "@/lib/account-link";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const PATH = "/api/me/discord";

/** H43, #2155 */
export function DiscordRow() {
  const { t } = useLocale();
  const { data, mutate } = useServerResource([PATH], (signal) =>
    api.get<DiscordAccountStatus>(PATH, { signal }),
  );
  const [busy, setBusy] = useState(false);
  if (!data || !(data.canLink || data.username)) return null;

  async function unlink() {
    setBusy(true);
    try {
      mutate(await api.delete<DiscordAccountStatus>(PATH));
      toast.success(t("discordUnlinked"), { compactTitle: "Discord" });
    } catch (error) {
      toast.error(apiErrorText(error, t, t("couldNotUnlinkDiscord")), { compactTitle: "Discord" });
    }
    setBusy(false);
  }

  async function link() {
    setBusy(true);
    try {
      await openDiscordLink("account");
    } catch (error) {
      toast.error(apiErrorText(error, t, t("couldNotLinkDiscord")), { compactTitle: "Discord" });
      setBusy(false);
    }
  }

  return (
    <li className="flex items-center gap-3 py-3">
      <DiscordLogoIcon aria-hidden="true" className="text-muted-foreground size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="type-label">Discord</p>
        <p className="text-muted-foreground truncate text-sm">
          {data.username ? t("discordLinkedAs", { name: data.username }) : t("discordNotLinked")}
        </p>
      </div>
      {data.username ? (
        <Button variant="outline" disabled={busy} onClick={unlink}>
          {t("discordUnlink")}
        </Button>
      ) : data.isAvailable ? (
        <LinkButton variant="outline" href="/discord-role">
          {t("discordLink")}
        </LinkButton>
      ) : (
        <Button variant="outline" disabled={busy} onClick={link}>
          {t("discordLink")}
        </Button>
      )}
    </li>
  );
}
