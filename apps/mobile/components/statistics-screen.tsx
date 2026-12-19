import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import type { TextStyle } from "react-native";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { EventStatistics } from "@/components/event-statistics";
import { BACKDROP_INK } from "@/components/form-ink";
import { InfoRow, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { WashPage } from "@/components/wash-page";
import { formatDeviceClock } from "@/lib/clock-options";
import { type EventStats, fetchEventStats } from "@/lib/event-stats";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { fetchMyScanStats, type MyScanStats } from "@/lib/scan-log";
import { SCAN_LOG_ROUTES } from "@/lib/scan-log-navigation";
import { canViewEventStatistics, canViewStaffStatistics } from "@/lib/tabs";
import { useRetryOnReconnect } from "@/lib/use-retry-on-reconnect";
import { colors } from "@/theme/colors";

/** Personal scan statistics and staff operations (H22-H27). */
export default function StatisticsScreen() {
  const router = useRouter();
  const { t } = useLocale();
  const { me, loading, error, refetch } = useMeContext();
  const [myStats, setMyStats] = useState<MyScanStats | null>(null);
  const [statsError, setStatsError] = useState<Error | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [eventStats, setEventStats] = useState<EventStats | null>(null);
  const [eventError, setEventError] = useState<Error | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const canViewStats = canViewStaffStatistics(me?.capabilities ?? []);
  const canViewEvent = canViewEventStatistics(me?.capabilities ?? []);

  const loadEventStats = useCallback(async () => {
    if (!canViewEvent) {
      setEventStats(null);
      setEventError(null);
      return;
    }
    setEventError(null);
    try {
      setEventStats(await fetchEventStats());
    } catch (cause) {
      setEventError(cause instanceof Error ? cause : new Error());
    }
  }, [canViewEvent]);

  const loadStats = useCallback(async () => {
    if (!canViewStats) {
      setMyStats(null);
      setStatsError(null);
      return;
    }
    setStatsLoading(true);
    setStatsError(null);
    try {
      setMyStats(await fetchMyScanStats());
    } catch (cause) {
      setStatsError(cause instanceof Error ? cause : new Error());
    } finally {
      setStatsLoading(false);
    }
  }, [canViewStats]);

  useFocusEffect(
    useCallback(() => {
      void loadStats();
      void loadEventStats();
    }, [loadStats, loadEventStats]),
  );

  // No connection yet when this screen first loaded — keep checking instead
  // of leaving the error on screen until the user manually retries.
  useRetryOnReconnect(statsError !== null, loadStats);
  useRetryOnReconnect(eventError !== null, loadEventStats);

  async function onRefresh() {
    setRefreshing(true);
    await Promise.all([refetch(), loadStats(), loadEventStats()]);
    setRefreshing(false);
  }

  const page = (children: ReactNode) => (
    <WashPage
      wash="activity"
      symbol="chart.bar.xaxis"
      title={t("accountStatistics")}
      lead={t("statisticsOverviewDescription")}
      refreshControl={
        me && canViewStats ? (
          <AppRefreshControl
            refreshing={refreshing}
            tintColor={String(colors.onBackdropSecondary)}
            onRefresh={() => void onRefresh()}
          />
        ) : undefined
      }
    >
      {children}
    </WashPage>
  );
  if (loading && !me) return page(<RequestFeedback loading />);
  if (!me) return page(<RequestFeedback error={error} onRetry={() => void refetch()} />);
  if (!canViewStats) {
    return page(
      <RequestFeedback
        error={new Error(t("statisticsStaffOnly"))}
        message={t("statisticsStaffOnly")}
      />,
    );
  }

  const totalScans = myStats
    ? (myStats.totalCount ??
      (myStats.accreditationCount ?? 0) +
        (myStats.presenceCount ?? 0) +
        (myStats.activityCount ?? 0))
    : null;

  return page(
    <>
      {statsError ? (
        <RequestFeedback
          error={statsError}
          message={t("statisticsCouldNotLoad")}
          onRetry={() => void loadStats()}
        />
      ) : null}

      {statsLoading && !myStats ? <RequestFeedback loading /> : null}
      {myStats ? (
        <>
          {/* The facts come first: this page is read for them; the breakdown follows. */}
          <Section title={t("statisticsActivityTitle")} footer={t("statisticsActivityFooter")}>
            <InfoRow
              label={t("statisticsPeopleReached")}
              value={displayCount(myStats?.uniquePeopleCount)}
              valueStyle={{ color: BACKDROP_INK.label, ...countStyle, fontWeight: "700" }}
            />
            <Separator />
            <InfoRow
              label={t("statisticsTotalScans")}
              value={displayCount(totalScans)}
              valueStyle={{ color: BACKDROP_INK.label, ...countStyle, fontWeight: "700" }}
            />
            <Separator />
            <InfoRow
              label={t("statisticsLastScan")}
              value={formatLastScan(myStats?.lastScanAt ?? null, t)}
            />
          </Section>

          <Section title={t("statisticsBreakdownTitle")}>
            <InfoRow
              label={t("myStatsAccreditation")}
              value={displayCount(myStats?.accreditationCount)}
              valueStyle={countStyle}
            />
            <Separator />
            <InfoRow
              label={t("myStatsPresence")}
              value={displayCount(myStats?.presenceCount)}
              valueStyle={countStyle}
            />
            <Separator />
            <InfoRow
              label={t("myStatsActivity")}
              value={displayCount(myStats?.activityCount)}
              valueStyle={countStyle}
            />
          </Section>
        </>
      ) : null}

      <Section title={t("statisticsHistoryTitle")}>
        <PressableFeedback
          feedback="opacity"
          accessibilityLabel={t("statisticsOpenHistory")}
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: SCAN_LOG_ROUTES.account,
              params: { from: "statistics" },
            })
          }
        >
          <InfoRow label={t("statisticsOpenHistory")} value="" accessoryIcon="chevron.right" />
        </PressableFeedback>
      </Section>

      {eventError && !eventStats ? (
        <RequestFeedback
          error={eventError}
          message={t("statisticsCouldNotLoad")}
          onRetry={() => void loadEventStats()}
        />
      ) : null}
      {eventStats ? <EventStatistics stats={eventStats} /> : null}
    </>,
  );
}

const countStyle: TextStyle = { fontVariant: ["tabular-nums"] };

function displayCount(value: number | null | undefined): string {
  return typeof value === "number" ? String(value) : "—";
}

function formatLastScan(iso: string | null, t: ReturnType<typeof useLocale>["t"]): string {
  if (!iso) return t("statisticsNoScans");
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return t("statisticsNoScans");
  return formatDeviceClock(date, undefined, {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
  });
}
