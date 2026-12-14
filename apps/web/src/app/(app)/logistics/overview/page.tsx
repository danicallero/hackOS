"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StatCard } from "@/components/common/stat-card";
import { useLiveQuery } from "@/hooks/use-live-query";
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
import { PresenceRepairs } from "./presence-repairs";
import { queryLoadError } from "./shared";

const PRESENCE_EVENTS = [EVENTS.LOGISTICS_PRESENCE_SCAN, EVENTS.LOGISTICS_ACTIVITY_SCAN];
const ACCREDITATION_EVENTS = [EVENTS.LOGISTICS_ACCREDITED, EVENTS.LOGISTICS_BADGE_ROTATED];

export default function LogisticsOverviewPage() {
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

  if (!canAccredit && !canReadPresence) {
    return <AccessDenied ask={t("presenceDeniedDesc")} />;
  }

  // H24/H27: each read model keeps its own failure and retry path so one
  // outage cannot make another operational dataset look empty or unknown.
  const loadError = (
    query: { error: unknown; refetch: () => void },
    fallback = t("attendanceDataUnavailable"),
  ) => queryLoadError(query.error, t, fallback, query.refetch);
  const footer = (error: ReturnType<typeof loadError>) => error && <ContextualError {...error} />;
  const sessionsError = loadError(sessions);
  const openSessions = sessions.data ?? [];

  return (
    <PageLayout>
      <PageHeader title={t("logisticsOverview")} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {canAccredit && (
          <StatCard
            label={t("accredited")}
            value={accreditation.data?.reduce((total, item) => total + item.count, 0) ?? "—"}
            hint={accreditation.data
              ?.map((item) => `${item.role ?? t("roleUnassigned")}: ${item.count}`)
              .join(", ")}
            footer={footer(loadError(accreditation, t("couldNotLoadStatistics")))}
          />
        )}
        {canReadPresence && (
          <>
            <StatCard
              label={t("presentNow")}
              value={estimate.data?.presentCount ?? "—"}
              hint={estimate.connected ? t("liveEstimate") : t("reconnectsAutomatically")}
              footer={footer(loadError(estimate))}
            />
            <StatCard
              label={t("openSessions")}
              value={sessions.data?.length ?? "—"}
              hint={t("enteredNotExited")}
              footer={footer(sessionsError)}
            />
            <StatCard
              label={t("staleSessions")}
              value={sessions.data?.filter((session) => session.stale).length ?? "—"}
              hint={t("staleSessionsHint")}
              footer={footer(sessionsError)}
            />
          </>
        )}
      </div>
      {canReadPresence && (
        <>
          <PresenceRepairs
            repairs={repairs.data ?? []}
            loading={repairs.loading}
            error={loadError(repairs)}
          />
          <OpenSessions
            sessions={openSessions}
            loading={sessions.loading}
            sessionsError={sessionsError}
            canRecordExit={canScanDoor}
            onExitRecorded={() => {
              estimate.refetch();
              sessions.refetch();
            }}
          />
        </>
      )}
    </PageLayout>
  );
}
