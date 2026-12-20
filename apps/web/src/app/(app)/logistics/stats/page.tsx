"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { StatisticsParticipantStatus } from "@hackos/shared/statistics";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { SquaresFourIcon } from "@phosphor-icons/react/dist/csr/SquaresFour";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { type LogisticsStats, logisticsApi, type PresenceHours } from "@/lib/logistics";
import { getPublicEvent } from "@/lib/public-content";
import { useCan, useMe } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { AfterPanel } from "./after-panel";
import { BeforePanels } from "./before-panels";
import { DuringPanel } from "./during-panel";
import { StatsExportMenu } from "./export-menu";
import {
  type ApplicationStats,
  type DataPhase,
  defaultDataPhase,
  errorMessage,
  type StatisticsScope,
  type StatisticsScopesResponse,
} from "./model";
import { StatisticsScopeMenu } from "./scope-menu";
import { StatsVisibility } from "./stats-visibility";

const PHASE_VIEWS = [
  { phase: "before", label: "phaseBefore" },
  { phase: "during", label: "phaseDuring" },
  { phase: "after", label: "phaseAfter" },
] as const;

const LOGISTICS_EVENTS = [
  EVENTS.LOGISTICS_ACCREDITED,
  EVENTS.LOGISTICS_BADGE_ROTATED,
  EVENTS.LOGISTICS_PRESENCE_SCAN,
  EVENTS.LOGISTICS_ACTIVITY_SCAN,
  EVENTS.LOGISTICS_MEAL_SCAN_BATCH,
  EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
];

// #933: planned headcounts only change when a meal plan does.
const MEAL_PLAN_EVENTS = [EVENTS.LOGISTICS_MEAL_PLAN_UPDATED];

const DATA_PHASES: DataPhase[] = ["before", "during", "after"];
const EMPTY_SCOPE_FILTERS: string[] = [];
const EMPTY_PARTICIPANT_FILTERS: Record<string, StatisticsParticipantStatus[]> = {};

/** H27: the figures open on the main form's participants. */
function defaultScopeKeys(scopes: StatisticsScope[]): string[] {
  const firstApplication = scopes.find((scope) => scope.kind === "application");
  return firstApplication ? [firstApplication.key] : scopes[0] ? [scopes[0].key] : [];
}

export default function LogisticsStatsPage() {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const me = useMe();
  const canLogisticsStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canManageStatistics = useCan(CAPABILITIES.STATISTICS_MANAGE);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const canGeneralStats = canLogisticsStats;
  const canStats = canGeneralStats || canManageStatistics || Boolean(me?.hasStatisticsPanels);
  const {
    tab: phase,
    setTab: setPhase,
    requested,
  } = useUrlTab({
    values: DATA_PHASES,
    defaultValue: "before",
  });
  const activePhase = canGeneralStats ? phase : "before";
  const phaseWasChosen = useRef(false);
  // A phase in the URL is a choice the event's default must not override.
  if (requested && DATA_PHASES.includes(requested as DataPhase)) phaseWasChosen.current = true;
  const [scopes, setScopes] = useState<StatisticsScope[]>([]);
  const [selectedScopeKeys, setSelectedScopeKeys] = usePersistedState<string[] | null>(
    "logistics-stats:scope-filters",
    null,
  );
  const activeScopeFilters = selectedScopeKeys ?? EMPTY_SCOPE_FILTERS;
  // H27: visibility is set per scope, so it needs exactly one scope in view.
  const canManageVisibility = canManageStatistics && activeScopeFilters.length === 1;
  const [participantStatusesByApplication, setParticipantStatusesByApplication] =
    usePersistedState<Record<string, StatisticsParticipantStatus[]> | null>(
      "logistics-stats:participant-status-filters",
      null,
    );
  const activeParticipantStatusFilters =
    participantStatusesByApplication ?? EMPTY_PARTICIPANT_FILTERS;
  const [scopesLoading, setScopesLoading] = useState(false);
  const [scopesLoaded, setScopesLoaded] = useState(false);
  const [applicationStats, setApplicationStats] = useState<ApplicationStats | null>(null);
  const [beforeLoading, setBeforeLoading] = useState(false);
  const [beforeError, setBeforeError] = useState<string | null>(null);
  const beforeRequest = useRef(0);
  const [editMode, setEditMode] = useState(false);
  const [hours, setHours] = useState<PresenceHours[]>([]);
  const [afterLoading, setAfterLoading] = useState(false);
  const [afterError, setAfterError] = useState<string | null>(null);

  const liveStats = useLiveQuery<LogisticsStats>(
    logisticsApi.stats,
    REALTIME_SCOPES.LOGISTICS,
    LOGISTICS_EVENTS,
    { enabled: canGeneralStats && activePhase !== "before", resourceKey: ["logistics", "stats"] },
  );
  const mealPlans = useLiveQuery(
    logisticsApi.mealPlans,
    REALTIME_SCOPES.LOGISTICS,
    MEAL_PLAN_EVENTS,
    {
      enabled: canGeneralStats && activePhase === "during",
      resourceKey: ["logistics", "meal-plans"],
    },
  );

  useEffect(() => {
    if (!canStats) return;
    getPublicEvent()
      .then((event) => {
        if (!phaseWasChosen.current) setPhase(defaultDataPhase(event));
      })
      // Only picks the default phase; the page works with its current default.
      .catch(() => undefined);
  }, [canStats, setPhase]);

  useEffect(() => {
    if (!canStats) return;
    setScopesLoading(true);
    setBeforeError(null);
    api
      .get<StatisticsScopesResponse>("/api/statistics/scopes")
      .then(({ scopes: items }) => {
        setScopes(items);
        setSelectedScopeKeys((current) => {
          const valid = (current ?? []).filter((key) => items.some((item) => item.key === key));
          return current !== null ? valid : defaultScopeKeys(items);
        });
        setScopesLoaded(true);
      })
      .catch((error) => setBeforeError(errorMessage(error, t, t("couldNotLoadStatistics"))))
      .finally(() => setScopesLoading(false));
  }, [canStats, setSelectedScopeKeys, t]);

  const selectedScopes = useMemo(
    () => scopes.filter((scope) => activeScopeFilters.includes(scope.key)),
    [scopes, activeScopeFilters],
  );
  const selectedApplicationIds = selectedScopes
    .filter((scope) => scope.kind === "application")
    .map((scope) => scope.id);
  const selectedApplicationId =
    selectedApplicationIds.length === 1 ? selectedApplicationIds[0] : null;
  const layoutKey = activeScopeFilters.slice().sort().join("|");

  const loadBefore = useCallback(
    async (background = false) => {
      const requestId = ++beforeRequest.current;
      // Application figures feed the before charts and the after funnel only.
      if (activePhase === "during") return;
      if (!scopesLoaded || activeScopeFilters.length === 0) {
        setApplicationStats(null);
        setBeforeLoading(false);
        return;
      }
      setBeforeLoading(true);
      setBeforeError(null);
      if (!background) setApplicationStats(null);
      try {
        const participantFilters = Object.fromEntries(
          selectedScopes
            .filter((scope) => scope.kind === "application")
            .map((scope) => [
              scope.key,
              activeParticipantStatusFilters[scope.key] ?? ["confirmed"],
            ]),
        );
        const next = await api.post<ApplicationStats>("/api/statistics/query", {
          scopes: activeScopeFilters,
          participant_filters: participantFilters,
        });
        if (requestId === beforeRequest.current) setApplicationStats(next);
      } catch (error) {
        if (requestId === beforeRequest.current)
          setBeforeError(errorMessage(error, t, t("couldNotLoadStatistics")));
      } finally {
        if (requestId === beforeRequest.current) setBeforeLoading(false);
      }
    },
    [
      activeParticipantStatusFilters,
      activePhase,
      activeScopeFilters,
      scopesLoaded,
      selectedScopes,
      t,
    ],
  );

  useEffect(() => {
    void loadBefore();
  }, [loadBefore]);

  const loadAfter = useCallback(async () => {
    if (!canGeneralStats || activePhase !== "after") return;
    setAfterLoading(true);
    setAfterError(null);
    try {
      setHours(await logisticsApi.presenceHours());
    } catch (error) {
      setAfterError(errorMessage(error, t, t("couldNotLoadStatistics")));
    } finally {
      setAfterLoading(false);
    }
  }, [activePhase, canGeneralStats, t]);

  useEffect(() => {
    void loadAfter();
  }, [loadAfter]);

  if (!canStats) {
    return <AccessDenied ask={t("logisticsStatsDeniedDesc")} />;
  }

  return (
    <PageLayout width="workspace">
      <div className="flex flex-col gap-(--page-section-gap)">
        <div className="space-y-3">
          <PageHeader
            title={t("logisticsStats")}
            nav={
              canGeneralStats ? (
                <UnderlineNav
                  label={t("eventPhaseLabel")}
                  items={PHASE_VIEWS.map((view) => ({
                    href: `/logistics/stats?tab=${view.phase}`,
                    label: t(view.label),
                    current: view.phase === activePhase,
                  }))}
                />
              ) : undefined
            }
            secondaryActions={
              <>
                <StatisticsScopeMenu
                  activePhase={activePhase}
                  scopes={scopes}
                  defaultScopeKeys={defaultScopeKeys(scopes)}
                  selectedScopeKeys={activeScopeFilters}
                  participantStatusesByApplication={activeParticipantStatusFilters}
                  onScopeChange={setSelectedScopeKeys}
                  onParticipantStatusesChange={(scopeKey, statuses) =>
                    setParticipantStatusesByApplication((current) => ({
                      ...(current ?? {}),
                      [scopeKey]: statuses,
                    }))
                  }
                  onReset={() => {
                    setSelectedScopeKeys(defaultScopeKeys(scopes));
                    setParticipantStatusesByApplication(null);
                  }}
                />

                {activePhase === "before" &&
                  (editMode ? (
                    <Button variant="secondary" onClick={() => setEditMode(false)}>
                      {t("finishCustomizePanel")}
                    </Button>
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <IconButton variant="outline" label={t("moreActions")}>
                          <DotsThreeIcon aria-hidden="true" weight="bold" />
                        </IconButton>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditMode(true)}>
                          <SquaresFourIcon aria-hidden="true" />
                          {t("customizePanel")}
                        </DropdownMenuItem>
                        {canManageVisibility && (
                          <DropdownMenuItem onSelect={() => setVisibilityOpen(true)}>
                            <EyeIcon aria-hidden="true" />
                            {t("panelVisibility")}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ))}
                {!isMobile && (
                  <StatsExportMenu
                    statistics={canExport}
                    attendance={activePhase === "after"}
                    compact={false}
                  />
                )}
              </>
            }
            mobileAction={
              isMobile ? (
                <StatsExportMenu
                  statistics={canExport}
                  attendance={activePhase === "after"}
                  compact
                />
              ) : undefined
            }
          />
        </div>
        <div className="space-y-4">
          {activePhase === "before" && (
            <>
              <BeforePanel
                applicationId={selectedApplicationId}
                layoutKey={layoutKey}
                stats={applicationStats}
                loading={beforeLoading || scopesLoading}
                error={beforeError}
                editMode={editMode}
                onRetry={loadBefore}
              />
              {canManageVisibility && (
                <StatsVisibility
                  scopeKey={activeScopeFilters[0]}
                  open={visibilityOpen}
                  onOpenChange={setVisibilityOpen}
                />
              )}
            </>
          )}
          {activePhase === "during" && (
            <DuringPanel stats={liveStats} mealPlans={mealPlans.data?.meals ?? []} />
          )}
          {activePhase === "after" && (
            <AfterPanel
              stats={liveStats.data}
              applicationStats={applicationStats}
              hours={hours}
              loading={afterLoading}
              error={afterError}
            />
          )}
        </div>
      </div>
    </PageLayout>
  );
}

function BeforePanel({
  applicationId,
  layoutKey,
  stats,
  loading,
  error,
  editMode,
  onRetry,
}: {
  applicationId: number | null;
  layoutKey: string;
  stats: ApplicationStats | null;
  loading: boolean;
  error: string | null;
  editMode: boolean;
  onRetry: () => void;
}) {
  return (
    <BeforePanels
      applicationId={applicationId}
      layoutKey={layoutKey}
      stats={stats}
      loading={loading}
      error={error}
      editMode={editMode}
      onRetry={onRetry}
    />
  );
}
