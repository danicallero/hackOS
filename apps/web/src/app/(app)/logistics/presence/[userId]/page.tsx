"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SectionCard } from "@/components/common/section-card";
import { PersonCardView } from "@/components/logistics/person-card";
import { errorMessage } from "@/components/logistics/ui";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { PresenceSection } from "../../../users/[id]/presence-tab";
import { RemoveBadge } from "./remove-badge";

/** H22-H24: where logistics repairs one person's badge and presence record. */
export default function LogisticsPersonPage() {
  const { t } = useLocale();
  const userId = Number(useParams<{ userId: string }>().userId);
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const canScanDoor = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canReadPresence = canScanDoor || canStats;

  const card = useServerResource(
    ["logistics", "person", userId],
    () => logisticsApi.lookupUser(userId),
    { enabled: canAccredit },
  );
  const timeline = useServerResource(
    ["users", userId, "presence-timeline"],
    (signal) => logisticsApi.presenceTimeline(userId, signal),
    { enabled: canReadPresence },
  );

  if (!canAccredit && !canReadPresence) {
    return <AccessDenied ask={t("presenceDeniedDesc")} />;
  }

  const person = card.data ?? timeline.data?.person;

  return (
    <PageLayout>
      <PageHeader
        context={<BackLink href="/logistics/presence?tab=people" label={t("peopleTab")} />}
        title={person ? personName({ ...person, userId }) : t("userNumberFallback", { id: userId })}
      />
      {card.error ? (
        <ContextualError
          message={errorMessage(card.error, t, t("userLookupFailed"))}
          onRetry={card.reload}
        />
      ) : null}
      {card.data && (
        <SectionCard title={t("accreditation")} bodyClassName="space-y-4">
          <PersonCardView card={card.data} />
          <RemoveBadge person={card.data} onRemoved={card.reload} />
        </SectionCard>
      )}
      {canReadPresence && <PresenceSection userId={userId} />}
    </PageLayout>
  );
}
