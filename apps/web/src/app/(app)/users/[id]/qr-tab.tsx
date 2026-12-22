"use client";

// H22-H23, H28

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import { QrCode, SkeletonQrCode } from "@/components/common/qr-code";
import { SkeletonRegion, SkeletonSection } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { isTransientError } from "@/lib/api";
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
          <div className="grid max-w-3xl gap-(--page-section-gap) sm:grid-cols-2 sm:items-start">
            <SkeletonQrCode />
            <SkeletonQrCode />
          </div>
        </SkeletonSection>
      </SkeletonRegion>
    );
  }

  if (error) {
    return (
      <EmptyState
        art="warning"
        title={t("couldNotLoadQrCodes")}
        description={apiErrorText(error, t, t("couldNotLoadQrPayloads"))}
        action={
          isTransientError(error) ? (
            <Button type="button" variant="outline" onClick={reload}>
              {t("retry")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <PageSection prominent title={t("ticketAndBadgeQr")}>
      <div className="grid max-w-3xl gap-(--page-section-gap) sm:grid-cols-2 sm:items-start">
        <QrCode variant="plain" value={payload?.ticketToken} label={t("entranceTicket")} />
        <QrCode variant="plain" value={payload?.badgeId} label={t("currentBadge")} />
      </div>
    </PageSection>
  );
}
