"use client";

// Accreditation QR / badge (H22-H23, H28).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { EmptyState } from "@/components/common/empty-state";
import { QrCode } from "@/components/common/qr-code";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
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
  } = useServerResource(["users", user.id, "ticket", user.badgeId], (signal) =>
    logisticsApi.userTicket(user.id, signal),
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], reload);
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_ACCREDITED, EVENTS.LOGISTICS_BADGE_ROTATED],
    reload,
    { enabled: canAccredit },
  );

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner className="size-5" />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        title={t("couldNotLoadQrCodes")}
        description={apiErrorText(error, t, t("couldNotLoadQrPayloads"))}
      />
    );
  }

  return (
    <SectionCard
      title={t("ticketAndBadgeQr")}
      description={t("ticketAndBadgeQrDesc")}
      bodyClassName="grid gap-4 md:grid-cols-2"
    >
      <QrCode variant="plain" value={payload?.ticketToken} label={t("entranceTicket")} />
      <QrCode variant="plain" value={payload?.badgeId} label={t("currentBadge")} />
    </SectionCard>
  );
}
