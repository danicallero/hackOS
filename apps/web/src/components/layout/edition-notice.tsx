"use client";

import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { ShellBanner } from "@/components/common/shell-banner";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";

/** A closed edition is read-only; the notice stays for as long as it is viewed. */
export function EditionNotice() {
  const me = useMe();
  const viewed = useViewedEditionKey();
  const { t } = useLocale();
  // The session already carries the edition: reading the editions list here would mount the notice after a second fetch (H72).
  const edition =
    me?.edition && (viewed === null || me.edition.eventKey === viewed) ? me.edition : null;
  if (edition?.status !== "closed") return null;

  return (
    <ShellBanner
      tone="info"
      icon={<LockSimpleIcon aria-hidden="true" className="text-primary size-4 shrink-0" />}
      action={null}
    >
      {t("editionClosedReadOnly", { name: edition.name })}
    </ShellBanner>
  );
}
