"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { LinkIconButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";

/** H39, H46: beside a time or the teams at the door, which only change on the page of their queue. */
export function QueueSettingsLink({ href }: { href: string }) {
  const { t } = useLocale();
  return (
    <LinkIconButton variant="ghost" size="icon-xs" href={href} label={t("changeInQueue")}>
      <PencilSimpleIcon aria-hidden="true" />
    </LinkIconButton>
  );
}
