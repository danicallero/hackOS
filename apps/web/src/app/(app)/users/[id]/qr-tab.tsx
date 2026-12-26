"use client";

// H22-H23, H28

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { QrCodeIcon } from "@phosphor-icons/react/dist/csr/QrCode";
import { CopyValue } from "@/components/common/copy-value";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { QrCode, SkeletonQrCode } from "@/components/common/qr-code";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import type { UserDetail } from "@/lib/types";

export function QrTab({ user }: { user: UserDetail }) {
  const { t } = useLocale();
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const {
    data: payload,
    loading,
    error,
    reload,
    refresh,
  } = useServerResource(["users", user.id, "ticket", user.badgeId], (signal) =>
    logisticsApi.userTicket(user.id, signal),
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], refresh);
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_ACCREDITED, EVENTS.LOGISTICS_BADGE_ROTATED],
    refresh,
    { enabled: canAccredit },
  );

  if (error) {
    return (
      <PageSection prominent title={t("ticketAndBadgeQr")}>
        <LoadFailure title={t("couldNotLoadQrCodes")} error={error} onRetry={reload} />
      </PageSection>
    );
  }

  return (
    <PageSection prominent title={t("ticketAndBadgeQr")}>
      <div className="grid gap-(--space-within-section) sm:grid-cols-2">
        <Code label={t("entranceTicket")} value={payload?.ticketToken} loading={loading} />
        <Code label={t("currentBadge")} value={payload?.badgeId} loading={loading} />
      </div>
    </PageSection>
  );
}

/** The same box with and without a code, so the two columns stay level in every state. */
function Code({
  label,
  value,
  loading,
}: {
  label: string;
  value: string | null | undefined;
  loading: boolean;
}) {
  const { t } = useLocale();
  return (
    <div data-slot="person-code" className="flex min-w-0 items-start gap-4">
      <div className="size-32 shrink-0">
        {loading ? (
          <SkeletonQrCode />
        ) : value ? (
          <QrCode variant="plain" value={value} label={label} showLabel={false} showValue={false} />
        ) : (
          <div className="flex size-full items-center justify-center rounded-control border border-dashed text-muted-foreground">
            <QrCodeIcon aria-hidden="true" className="size-8" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="type-label">{label}</h3>
        {!loading &&
          (value ? (
            <CopyValue
              value={value}
              label={t("copyCode")}
              messages={{ title: "copyCode", failure: "standTagCouldNotCopy" }}
              className="text-sm text-muted-foreground"
            />
          ) : (
            <p className="text-sm text-muted-foreground">{t("notAvailable")}</p>
          ))}
      </div>
    </div>
  );
}
