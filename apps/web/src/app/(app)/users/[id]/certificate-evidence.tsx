"use client";

import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { PresenceTimeline } from "@/components/logistics/presence-timeline";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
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
        <ContextualError
          message={apiErrorText(evidence.error, t, t("couldNotLoadCertificates"))}
          onRetry={canRetry(evidence.error) ? evidence.reload : undefined}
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
