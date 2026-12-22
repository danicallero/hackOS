"use client";

import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { PresenceTimeline } from "@/components/logistics/presence-timeline";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { PresenceTimelineData } from "@/lib/logistics";

/** #1083: the evidence `presence:manage` reads when it cannot read presence itself. */
export function useCertificateEvidence(userId: number, enabled: boolean) {
  return useServerResource(
    ["certificate-evidence", userId],
    (signal) =>
      api.get<PresenceTimelineData>(`/api/users/${userId}/certificate-evidence`, { signal }),
    { enabled: enabled && Number.isFinite(userId) },
  );
}

export function CertificateEvidence({ userId }: { userId: number }) {
  const { t } = useLocale();
  const evidence = useCertificateEvidence(userId, true);
  return (
    <PageSection prominent title={t("presence")}>
      {evidence.error ? (
        <LoadFailure
          title={t("couldNotLoadPresenceTitle")}
          error={evidence.error}
          onRetry={evidence.reload}
        />
      ) : evidence.data ? (
        <PresenceTimeline data={evidence.data} />
      ) : (
        <SkeletonRegion>
          <SkeletonRows rows={3} compact />
        </SkeletonRegion>
      )}
    </PageSection>
  );
}
