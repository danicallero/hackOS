"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { ContextualError } from "@/components/common/contextual-error";
import { type Kpi, KpiStrip } from "@/components/common/kpi-strip";
import { useLiveQuery } from "@/hooks/use-live-query";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  type AccreditationRoleCount,
  logisticsApi,
  type OpenPresenceSession,
  type PresenceEstimate,
  type PresenceRepair,
} from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { OpenSessions } from "./open-sessions";
import { ReviewList, reviewItems } from "./review-list";
import { queryLoadError } from "./shared";

const PRESENCE_EVENTS = [EVENTS.LOGISTICS_PRESENCE_SCAN, EVENTS.LOGISTICS_ACTIVITY_SCAN];
const ACCREDITATION_EVENTS = [EVENTS.LOGISTICS_ACCREDITED, EVENTS.LOGISTICS_BADGE_ROTATED];

export function OverviewTab() {
  const { t } = useLocale();
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const canScanDoor = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canReadPresence = canScanDoor || canStats;

  const accreditation = useLiveQuery<AccreditationRoleCount[]>(
    async () => (await logisticsApi.accreditationStats()).byRole,
    REALTIME_SCOPES.LOGISTICS,
    ACCREDITATION_EVENTS,
    { enabled: canAccredit, debounceMs: 400, resourceKey: ["logistics", "accreditation"] },
  );
  const presenceQuery = { enabled: canReadPresence, debounceMs: 400 };
  const estimate = useLiveQuery<PresenceEstimate>(
    logisticsApi.presenceEstimate,
    REALTIME_SCOPES.LOGISTICS,
    PRESENCE_EVENTS,
    { ...presenceQuery, resourceKey: ["logistics", "presence", "estimate"] },
  );
  const sessions = useLiveQuery<OpenPresenceSession[]>(
    async () => (await logisticsApi.presenceOpenSessions()).items,
    REALTIME_SCOPES.LOGISTICS,
    PRESENCE_EVENTS,
    { ...presenceQuery, resourceKey: ["logistics", "presence", "open-sessions"] },
  );
  const repairs = useLiveQuery<PresenceRepair[]>(
    async () => (await logisticsApi.presenceConflicts()).items,
    REALTIME_SCOPES.LOGISTICS,
    PRESENCE_EVENTS,
    { ...presenceQuery, resourceKey: ["logistics", "presence", "conflicts"] },
  );

  // H24/H27: separate failure and retry per read, so one outage cannot make other data look empty.
  const loadError = (
    query: { error: unknown; refetch: () => Promise<unknown> },
    fallback = t("attendanceDataUnavailable"),
  ) => queryLoadError(query.error, fallback, query.refetch);
  const sessionsError = loadError(sessions);
  const repairsError = loadError(repairs);
  const openSessions = sessions.data ?? [];
  const review = reviewItems(repairs.data ?? [], openSessions);
  const refresh = () => {
    void estimate.refetch();
    void sessions.refetch();
  };

  const accreditationError = loadError(accreditation, t("couldNotLoadStatistics"));
  const estimateError = loadError(estimate);
  const figures: Kpi[] = [
    ...(canAccredit
      ? [
          {
            id: "accredited",
            label: t("accredited"),
            value: accreditation.data?.reduce((total, item) => total + item.count, 0) ?? null,
            href: "/logistics/presence?tab=people",
          },
        ]
      : []),
    ...(canReadPresence
      ? [
          {
            id: "present",
            label: t("presentEstimate"),
            value: estimate.data?.presentCount ?? null,
            context: estimate.connected ? undefined : t("reconnectsAutomatically"),
            href: canScanDoor ? "/logistics/presence?tab=hours" : undefined,
          },
        ]
      : []),
  ];

  return (
    <>
      <KpiStrip label={t("logisticsOverview")} items={figures} />
      {canAccredit && accreditationError && (
        <ContextualError
          message={apiErrorText(accreditationError.cause, t, accreditationError.title)}
          error={accreditationError.cause}
          onRetry={accreditationError.onRetry}
        />
      )}
      {canReadPresence && estimateError && (
        <ContextualError
          message={apiErrorText(estimateError.cause, t, estimateError.title)}
          error={estimateError.cause}
          onRetry={estimateError.onRetry}
        />
      )}
      {canReadPresence && (
        <>
          <ReviewList
            items={review}
            loading={repairs.loading || sessions.loading}
            errors={[repairsError, sessionsError]}
            canRecordExit={canScanDoor}
            onExitRecorded={refresh}
          />
          <OpenSessions
            sessions={openSessions.filter((session) => session.userId != null && !session.stale)}
            loading={sessions.loading}
            sessionsError={sessionsError}
          />
        </>
      )}
    </>
  );
}
