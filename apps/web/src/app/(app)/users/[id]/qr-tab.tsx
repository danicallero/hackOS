"use client";

// H22-H23, H28

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { QrCode, SkeletonQrCode } from "@/components/common/qr-code";
import { SkeletonRegion, SkeletonSection } from "@/components/common/skeletons";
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

  if (loading) {
    return (
      <SkeletonRegion>
        <SkeletonSection prominent>
          <div className="grid max-w-3xl gap-(--space-within-section) sm:grid-cols-2 sm:items-start">
            <SkeletonQrCode />
            <SkeletonQrCode />
          </div>
        </SkeletonSection>
      </SkeletonRegion>
    );
  }

  if (error) {
    return (
      <PageSection prominent title={t("ticketAndBadgeQr")}>
        <LoadFailure title={t("couldNotLoadQrCodes")} error={error} onRetry={reload} />
      </PageSection>
    );
  }

  return (
    <PageSection prominent title={t("ticketAndBadgeQr")}>
      <div className="grid max-w-3xl gap-(--space-within-section) sm:grid-cols-2">
        <QrCode
          variant="plain"
          value={payload?.ticketToken}
          label={t("entranceTicket")}
          emptyArt="ticket"
        />
        <QrCode
          variant="plain"
          value={payload?.badgeId}
          label={t("currentBadge")}
          emptyArt="scanNfc"
        />
      </div>
    </PageSection>
  );
}
