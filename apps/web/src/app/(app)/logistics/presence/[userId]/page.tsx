"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorMessage } from "@/components/logistics/ui";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { PresenceSection } from "../../../users/[id]/presence-tab";
import { BadgeActions } from "./badge-actions";
import { PersonFacts } from "./person-facts";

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
  const name = person ? personName({ ...person, userId }) : t("userNumberFallback", { id: userId });
  const lastPass = timeline.data?.signals.findLast(
    (signal) => signal.kind === "in" || signal.kind === "out",
  );
  const reload = () => {
    void card.reload();
    void timeline.reload();
  };

  return (
    <PageLayout>
      <PageHeader
        context={<BackLink href="/logistics/presence?tab=people" label={t("peopleTab")} />}
        leading={<UserAvatar name={name} userId={userId} image={null} decorative />}
        title={name}
        state={
          (lastPass || card.data) && (
            <>
              {lastPass && (lastPass.kind === "in" || card.data?.hasEventAccess !== false) && (
                <StatusBadge tone={lastPass.kind === "in" ? "success" : "neutral"}>
                  {lastPass.kind === "in" ? t("presenceInside") : t("presenceOutside")}
                </StatusBadge>
              )}
              {card.data?.hasEventAccess === false && (
                <StatusBadge tone="danger">{t("noEventAccessStatus")}</StatusBadge>
              )}
              {card.data?.confirmed === false && (
                <StatusBadge tone="warning">{t("notConfirmed")}</StatusBadge>
              )}
            </>
          )
        }
        meta={
          card.data && (
            <>
              <span className="font-mono text-sm wrap-anywhere">
                {card.data.currentBadge ?? t("noBadge")}
              </span>
              {card.data.email && (
                <span className="text-muted-foreground text-sm break-all">{card.data.email}</span>
              )}
            </>
          )
        }
        primaryAction={card.data && <BadgeActions person={card.data} onChanged={reload} />}
      />
      {card.error ? (
        <ContextualError
          message={errorMessage(card.error, t, t("userLookupFailed"))}
          onRetry={card.reload}
        />
      ) : null}
      {card.data && <PersonFacts person={card.data} />}
      {canReadPresence && <PresenceSection userId={userId} />}
    </PageLayout>
  );
}
