import { useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ColorValue,
  ScrollView,
  Text,
  type TextStyle,
  useWindowDimensions,
  View,
} from "react-native";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { FilterMenu } from "@/components/filter-menu";
import { ActionButton, EmptyState, InfoRow, Section, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import {
  buildPeopleIndex,
  detailLabel,
  ManualLogDetails,
  type PeopleLookup,
  scannerOperationLabel,
  subjectLabel,
} from "@/components/scan-details";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { alert } from "@/lib/alert";
import { CLOCK_SKEW_TOLERANCE_MS } from "@/lib/api";
import { scanFailureText } from "@/lib/api-error-reason";
import { formatDeviceClock } from "@/lib/clock-options";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { SCAN_LOG_ROUTES } from "@/lib/scan-log-navigation";
import { listScannerActivities, listScannerPeople } from "@/lib/scanner-db";
import { scannerQueueHealth } from "@/lib/scanner-state";
import type {
  PendingScan,
  ScannerActivity,
  ScannerPerson,
  ScannerSyncErrorEntry,
} from "@/lib/scanner-types";
import { useQueueTransitionHaptics } from "@/lib/use-queue-haptics";
import { retriableSyncFailure, useScannerSync } from "@/lib/use-scanner";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { radius, space, type } from "@/theme";
import { colors } from "@/theme/colors";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { useOperatorListColumn } from "@/theme/layout-screens";

type QueueFilter = PendingScan["status"];

/** Where a row's text starts, under its title and past its symbol. */
const ROW_TEXT_INSET = 29;

/** Everything this device has scanned and the server's answer to it, opened from a scanner (H25). */
export default function SyncQueueScreen() {
  const listColumn = useOperatorListColumn();
  const { language, t } = useLocale();
  const router = useRouter();
  const sync = useScannerSync();
  useQueueTransitionHaptics(sync.queue);
  const scrollRef = useRef<ScrollView>(null);
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const [filters, setFilters] = useState<QueueFilter[]>([]);
  const [people, setPeople] = useState<ScannerPerson[]>([]);
  const [activities, setActivities] = useState<ScannerActivity[]>([]);
  const [labelsError, setLabelsError] = useState<Error | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const trueTop = useTrueTopScroll(scrollRef);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await sync.sync();
    } finally {
      setRefreshing(false);
    }
  }

  const loadLabels = useCallback(async () => {
    try {
      const [nextPeople, nextActivities] = await Promise.all([
        listScannerPeople(),
        listScannerActivities(),
      ]);
      setPeople(nextPeople);
      setActivities(nextActivities);
      setLabelsError(null);
    } catch (cause) {
      setLabelsError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }, []);

  useEffect(() => {
    // A completed sync replaces the local roster, and with it the names beside the queued scans.
    void sync.lastSync;
    void sync.queue.length;
    void loadLabels();
  }, [loadLabels, sync.lastSync, sync.queue.length]);

  const queue = useMemo(() => {
    const shown = sync.queue.filter((scan) => !filters.length || filters.includes(scan.status));
    const newestFirst = shown.reverse();
    // The scans someone has to act on come first: the rest confirm themselves.
    return [
      ...newestFirst.filter((scan) => scan.status === "failed"),
      ...newestFirst.filter((scan) => scan.status !== "failed"),
    ];
  }, [filters, sync.queue]);

  // Shared by every row: the queue can hold hundreds of scans.
  const peopleIndex = useMemo(() => buildPeopleIndex(people), [people]);
  const activitiesById = useMemo(
    () => new Map(activities.map((activity) => [activity.id, activity])),
    [activities],
  );
  const queueById = useMemo(() => new Map(sync.queue.map((scan) => [scan.id, scan])), [sync.queue]);

  const discard = useCallback(
    (id: string) => {
      alert(t("scannerDiscardScanTitle"), t("scannerDiscardScanBody"), [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("scannerDiscardScan"),
          style: "destructive",
          onPress: () => {
            void haptic("warning");
            void sync.discardScan(id);
          },
        },
      ]);
    },
    [t, sync.discardScan],
  );

  // Every attempt without connection fails the same way: one line says it.
  const errors = useMemo(() => {
    const seen = new Set<string>();
    return sync.errorHistory.filter(({ scanId, type: kind, message }) => {
      const key = [scanId, kind, message].join();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [sync.errorHistory]);

  const health = scannerQueueHealth(sync.queue, sync.localError);
  const syncError = sync.autoRetryPaused && sync.error ? sync.error : null;
  const clockIsOff =
    sync.clockSkewMs !== null && Math.abs(sync.clockSkewMs) > CLOCK_SKEW_TOLERANCE_MS;

  const states: Array<{ id: QueueFilter; label: string; count: number; color: ColorValue }> = [
    {
      id: "failed",
      label: t("scannerQueueRejected"),
      count: health.attention,
      color: colors.destructiveText,
    },
    {
      id: "pending",
      label: t("scannerQueueWaiting"),
      count: health.saved,
      color: colors.warningText,
    },
    {
      id: "acknowledged",
      label: t("scannerQueueConfirmed"),
      count: health.confirmed,
      color: colors.successText,
    },
  ];

  return (
    <ScrollView
      ref={scrollRef}
      {...trueTop.scrollProps}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        ...listColumn,
        gap: space.xl,
        paddingTop: space.lg,
        paddingBottom: Math.max(32, tabBarBottomInset + 16),
      }}
      refreshControl={
        <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
      }
    >
      {clockIsOff ? <ClockSkewBanner /> : null}
      {sync.localError ? (
        <RequestFeedback error={sync.localError} message={t("scannerStorageFailed")} />
      ) : labelsError ? (
        <RequestFeedback error={labelsError} onRetry={() => void loadLabels()} />
      ) : null}
      {syncError ? (
        <RequestFeedback
          error={retriableSyncFailure(syncError)}
          message={t("scannerSyncRejected")}
          onRetry={() => void sync.sync()}
        />
      ) : null}
      {syncError && !syncError.conflict ? <StaleDataBanner updatedAt={sync.lastSync} /> : null}

      <Section>
        {sync.queue.length > 0 ? (
          <>
            <QueueFigures states={states} />
            <Separator />
          </>
        ) : null}
        <InfoRow
          label={t("scannerQueueLastSync")}
          value={sync.lastSync ? formatDateTime(sync.lastSync, language) : t("scannerNeverSynced")}
        />
        <Separator />
        <PressableFeedback
          feedback="row"
          accessibilityLabel={t("scanLogTitle")}
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: SCAN_LOG_ROUTES.scanner, params: { from: "scanner" } })
          }
        >
          <InfoRow label={t("scanLogTitle")} value="" accessoryIcon="chevron.right" />
        </PressableFeedback>
        <Separator />
        <ActionButton
          icon="arrow.triangle.2.circlepath"
          label={t("scannerSync")}
          busy={sync.syncing}
          onPress={() => void sync.sync()}
        />
        {health.attention > 1 ? (
          <>
            <Separator />
            <ActionButton
              icon="arrow.clockwise"
              label={t("scannerRetryFailed")}
              disabled={sync.syncing}
              onPress={() => void sync.retryFailed()}
            />
          </>
        ) : null}
      </Section>

      {sync.queue.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.lg,
              justifyContent: "space-between",
              paddingLeft: space.lg,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{ ...type.headline, color: colors.secondaryLabel, flexShrink: 1 }}
            >
              {t("scannerCurrentQueue")}
            </Text>
            <FilterMenu
              accessibilityLabel={t("scannerQueueFilter")}
              active={filters.length > 0}
              items={[
                { id: "all", label: t("scannerQueueFilterAll"), selected: filters.length === 0 },
                ...states.map(({ id, label }) => ({
                  id,
                  label,
                  icon: STATE_SYMBOL[id],
                  selected: filters.includes(id),
                })),
              ]}
              onSelect={(id) => {
                const state = states.find((item) => item.id === id)?.id;
                setFilters((current) => {
                  if (!state) return [];
                  return current.includes(state)
                    ? current.filter((item) => item !== state)
                    : [...current, state];
                });
              }}
            />
          </View>
          {queue.length === 0 ? (
            <Section>
              <NoResultsState inline onClear={() => setFilters([])} />
            </Section>
          ) : (
            <Section>
              {queue.map((scan, index) => (
                <View key={scan.id}>
                  {index > 0 ? <Separator inset={16 + ROW_TEXT_INSET} /> : null}
                  <QueueRow
                    activities={activities}
                    activitiesById={activitiesById}
                    people={people}
                    peopleIndex={peopleIndex}
                    scan={scan}
                    onDiscard={discard}
                    onRetry={sync.retryOne}
                  />
                </View>
              ))}
            </Section>
          )}
        </View>
      ) : (
        <EmptyState
          icon="arrow.triangle.2.circlepath"
          art="inbox"
          fill={errors.length === 0}
          title={t("scannerNoQueue")}
          description={t("scannerNoQueueDescription")}
        />
      )}

      {errors.length > 0 ? (
        <Section title={t("scannerErrorHistoryTitle")} footer={t("scannerErrorHistoryFooter")}>
          {errors.map((entry, index) => (
            <View key={entry.id}>
              {index > 0 ? <Separator inset={16 + ROW_TEXT_INSET} /> : null}
              <ErrorHistoryRow
                activitiesById={activitiesById}
                entry={entry}
                peopleIndex={peopleIndex}
                scan={queueById.get(entry.scanId)}
              />
            </View>
          ))}
        </Section>
      ) : null}
    </ScrollView>
  );
}

const STATE_SYMBOL = {
  failed: "exclamationmark.triangle",
  pending: "internaldrive",
  acknowledged: "checkmark.circle",
} as const satisfies Record<QueueFilter, string>;

/** How many scans are in each state, side by side; one per line at accessibility text sizes. */
function QueueFigures({
  states,
}: {
  states: Array<{ id: string; label: string; count: number; color: ColorValue }>;
}) {
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  return (
    <View
      style={{
        flexDirection: stacked ? "column" : "row",
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
      }}
    >
      {states.map(({ id, label, count, color }) => (
        <View
          key={id}
          accessible
          accessibilityLabel={`${label}, ${count}`}
          style={{ flex: stacked ? undefined : 1, gap: 2 }}
        >
          <Text style={{ ...FIGURE, color: count > 0 ? color : colors.secondaryLabel }}>
            {count}
          </Text>
          <Text style={{ ...type.footnote, color: colors.secondaryLabel, lineHeight: 18 }}>
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const FIGURE: TextStyle = { ...type.title, fontVariant: ["tabular-nums"], fontWeight: "700" };

const QueueRow = memo(function QueueRow({
  scan,
  people,
  peopleIndex,
  activities,
  activitiesById,
  onRetry,
  onDiscard,
}: {
  scan: PendingScan;
  people: ScannerPerson[];
  peopleIndex: PeopleLookup;
  activities: ScannerActivity[];
  activitiesById: Map<number, ScannerActivity>;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { language, t } = useLocale();
  const failed = scan.status === "failed";
  const state = queueState(scan, t);
  const operation = scannerOperationLabel(scan, t);
  const subject = subjectLabel(scan, peopleIndex);
  const title = subject ?? operation;
  const detail = [subject && operation, detailLabel(scan, activitiesById, t)]
    .filter(Boolean)
    .join(", ");
  const time = formatDateTime(scan.createdAt, language);
  return (
    <View style={{ gap: space.md, paddingHorizontal: 16, paddingVertical: 14 }}>
      <View
        accessible
        accessibilityLabel={[title, detail, state.label, time].join(", ")}
        style={{ flexDirection: "row", gap: 10 }}
      >
        <SymbolView name={state.icon} tintColor={state.color} size={19} accessible={false} />
        <View style={{ flex: 1, gap: 2 }}>
          <TitleLine
            align="baseline"
            trailing={<Text style={{ ...TIME, color: colors.secondaryLabel }}>{time}</Text>}
          >
            <Text
              numberOfLines={accessibilityText ? undefined : 1}
              style={{ ...type.callout, color: colors.label, fontWeight: "700" }}
            >
              {title}
            </Text>
          </TitleLine>
          <Text style={{ ...type.compact, color: colors.secondaryLabel }}>{detail}</Text>
          {scan.status === "acknowledged" ? null : (
            <Text style={{ ...type.footnote, color: state.color, lineHeight: 18 }}>
              {state.label}
            </Text>
          )}
        </View>
      </View>
      {failed ? (
        <View style={{ gap: space.md, paddingLeft: ROW_TEXT_INSET }}>
          <ManualLogDetails activities={activities} people={people} scan={scan} />
          <View style={{ flexDirection: accessibilityText ? "column" : "row", gap: space.sm }}>
            <ActionButton
              variant="outlined"
              label={t("retry")}
              onPress={() => onRetry(scan.id)}
              style={accessibilityText ? undefined : { flex: 1 }}
            />
            <ActionButton
              variant="outlined"
              destructive
              label={t("scannerDiscardScan")}
              onPress={() => onDiscard(scan.id)}
              style={accessibilityText ? undefined : { flex: 1 }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
});

const TIME: TextStyle = { ...type.caption, fontVariant: ["tabular-nums"] };

const ErrorHistoryRow = memo(function ErrorHistoryRow({
  entry,
  scan,
  peopleIndex,
  activitiesById,
}: {
  entry: ScannerSyncErrorEntry;
  scan?: PendingScan;
  peopleIndex: PeopleLookup;
  activitiesById: Map<number, ScannerActivity>;
}) {
  const { language, t } = useLocale();
  const rejected = entry.type === "rejected";
  const context = scan
    ? `${subjectLabel(scan, peopleIndex) ?? scannerOperationLabel(scan, t)}, ${detailLabel(scan, activitiesById, t)}`
    : scannerOperationLabel(entry, t);
  return (
    <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 14 }}>
      <SymbolView
        accessible={false}
        name={rejected ? "xmark.circle.fill" : "arrow.clockwise"}
        size={19}
        tintColor={rejected ? colors.destructiveText : colors.warningText}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <TitleLine
          align="baseline"
          trailing={
            <Text style={{ ...TIME, color: colors.secondaryLabel }}>
              {formatDateTime(entry.occurredAt, language)}
            </Text>
          }
        >
          <Text style={{ ...type.callout, color: colors.label, fontWeight: "700" }}>
            {t(rejected ? "scannerErrorRejected" : "scannerErrorRetryable")}
          </Text>
        </TitleLine>
        <Text selectable style={{ ...type.compact, color: colors.secondaryLabel }}>
          {scanFailureText(entry.message, t)}
        </Text>
        <Text selectable style={{ ...type.footnote, color: colors.secondaryLabel, lineHeight: 18 }}>
          {context}
        </Text>
      </View>
    </View>
  );
});

function ClockSkewBanner() {
  const { t } = useLocale();
  return (
    <View
      accessibilityRole="alert"
      style={{
        alignItems: "flex-start",
        backgroundColor: colors.warningSurface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexDirection: "row",
        gap: 10,
        padding: space.lg,
      }}
    >
      <SymbolView
        name="clock.badge.exclamationmark.fill"
        tintColor={colors.warningText}
        size={20}
        accessible={false}
      />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ ...type.subhead, color: colors.label, fontWeight: "700" }}>
          {t("clockSkewTitle")}
        </Text>
        <Text style={{ ...type.footnote, color: colors.label, lineHeight: 18 }}>
          {t("clockSkewBody")}
        </Text>
      </View>
    </View>
  );
}

function queueState(scan: PendingScan, t: ReturnType<typeof useLocale>["t"]) {
  if (scan.status === "failed") {
    return {
      color: colors.destructiveText,
      icon: "exclamationmark.triangle.fill" as const,
      label: scan.lastError ? scanFailureText(scan.lastError, t) : t("scannerStateAttention"),
    };
  }
  if (scan.status === "pending") {
    return {
      color: colors.warningText,
      icon: scan.lastError ? ("arrow.clockwise" as const) : ("internaldrive.fill" as const),
      label: scan.lastError ? t("scannerOfflineWaiting") : t("scannerStateSaved"),
    };
  }
  return {
    color: colors.successText,
    icon: "checkmark.circle.fill" as const,
    label: t("scannerStateConfirmed"),
  };
}

function formatDateTime(iso: string, language: string): string {
  return formatDeviceClock(iso, language, {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
  });
}
