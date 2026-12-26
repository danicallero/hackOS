"use client";

import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { ShellBanner } from "@/components/common/shell-banner";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";

export function useClosedEdition() {
  const me = useMe();
  const viewed = useViewedEditionKey();
  // The session already carries the edition: reading the editions list here would mount the notice after a second fetch (H72).
  const edition =
    me?.edition && (viewed === null || me.edition.eventKey === viewed) ? me.edition : null;
  return edition?.status === "closed" ? edition : null;
}

/** A closed edition is read-only; the notice stays for as long as it is viewed. */
export function EditionNotice() {
  const edition = useClosedEdition();
  const { t } = useLocale();
  if (!edition) return null;

  return (
    <ShellBanner tone="info" icon={<LockSimpleIcon />} action={null}>
      {t("editionClosedReadOnly", { name: edition.name })}
    </ShellBanner>
  );
}
