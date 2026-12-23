"use client";

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

export function EmailRow() {
  const { me } = useSessionContext();
  const { t } = useLocale();
  if (!me) return null;

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <EnvelopeSimpleIcon aria-hidden="true" className="text-muted-foreground size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="type-label">{t("emailAddressTitle")}</p>
        <p className="text-muted-foreground wrap-anywhere text-sm">
          {me.email}
          <span className="text-foreground ml-2 whitespace-nowrap text-xs">
            {t("primaryEmail")}
          </span>
        </p>
      </div>
      <StatusBadge tone={me.emailVerified ? "success" : "warning"}>
        {t(me.emailVerified ? "verified" : "unverified")}
      </StatusBadge>
    </li>
  );
}
