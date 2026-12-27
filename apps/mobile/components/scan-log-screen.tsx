import { scheduleTypeMeta } from "@hackos/shared/display-labels";
import { deviceTimeZone } from "@hackos/shared/event-time";
import { type Href, useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { ActionButton, EmptyState, Section, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { TitledPage } from "@/components/titled-page";
import { formatDeviceClock } from "@/lib/clock-options";
import { eventDayKey } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { fetchScanLog, type ScanLogEntry } from "@/lib/scan-log";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { toError } from "@/lib/to-error";
import { space, type } from "@/theme";
import { colors } from "@/theme/colors";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

const PAGE_SIZE = 30;

const SOURCE_ICON: Record<ScanLogEntry["source"], SymbolViewProps["name"]> = {
  accreditation: "person.badge.key.fill",
  door: "door.left.hand.open",
  activity: "list.bullet.rectangle",
};

const dayKey = (value: string | Date) => eventDayKey(value, deviceTimeZone());

function dayHeading(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(iso) === dayKey(today)) return "today";
  if (dayKey(iso) === dayKey(yesterday)) return "yesterday";
  return formatDeviceClock(date, language, { day: "numeric", month: "long" });
}

export function ScanLogScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const { language, t } = useLocale();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ScanLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failedOffset, setFailedOffset] = useState(0);
  const [error, setError] = useState<Error | null>(null);

  const origin = Array.isArray(from) ? from[0] : from;
  const fallbackRoute: Href =
    origin === "statistics"
      ? "/others/statistics"
      : origin === "scanner" || pathname.includes("/scan/")
        ? "/(tabs)/scan"
        : "/(tabs)/others/account";

  const load = useCallback(async (offset: number) => {
    const page = await fetchScanLog(PAGE_SIZE, offset);
    setTotal(page.total);
    setItems((prev) => (offset === 0 ? page.items : [...prev, ...page.items]));
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await load(0);
    } catch (cause) {
      setFailedOffset(0);
      setError(toError(cause));
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function loadMore() {
    if (loadingMore || items.length >= total) return;
    setLoadingMore(true);
    setError(null);
    try {
      await load(items.length);
    } catch (cause) {
      setFailedOffset(items.length);
      setError(toError(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return items;
    return items.filter((entry) => searchableEntryText(entry, t).includes(needle));
  }, [items, query, t]);

  function openEntry(entry: ScanLogEntry) {
    const params = { id: String(entry.subjectUserId) };
    if (entry.source === "accreditation") {
      if (pathname.includes("/scan/")) {
        router.push({ pathname: "/scan/person/[id]", params });
      } else {
        router.push({ pathname: "/others/person/[id]", params });
      }
      return;
    }
    const focusParams = {
      ...params,
      focusLogId: String(entry.id),
      focusSource: entry.source,
    };
    if (pathname.includes("/scan/")) {
      router.push({ pathname: "/scan/person/[id]", params: focusParams });
    } else {
      router.push({ pathname: "/others/person/[id]", params: focusParams });
    }
  }

  const groups: { heading: string; entries: ScanLogEntry[] }[] = [];
  for (const entry of filteredItems) {
    const heading = dayHeading(entry.occurredAt, language);
    const last = groups[groups.length - 1];
    if (last?.heading === heading) last.entries.push(entry);
    else groups.push({ heading, entries: [entry] });
  }

  return (
    <TitledPage
      title={t("scanLogTitle")}
      back={fallbackRoute}
      gap={space.xl}
      onRefresh={reload}
      search={{
        label: t("scheduleSearch"),
        placeholder: t("scanLogSearchPlaceholder"),
        query,
        onChange: setQuery,
      }}
    >
      {items.length > 0 || error ? null : loading ? (
        <RequestFeedback loading />
      ) : (
        <EmptyState
          icon="clock.arrow.circlepath"
          art="clock"
          fill={false}
          title={t("statisticsNoScans")}
        />
      )}
      {error ? (
        <RequestFeedback
          error={error}
          onRetry={() => void (failedOffset === 0 ? reload() : loadMore())}
        />
      ) : null}
      {items.length > 0 && filteredItems.length === 0 && !error ? <NoResultsState /> : null}
      {groups.map((group) => (
        <Section
          key={group.heading}
          title={
            group.heading === "today"
              ? t("scanLogToday")
              : group.heading === "yesterday"
                ? t("scanLogYesterday")
                : group.heading
          }
        >
          {group.entries.map((entry, index) => (
            <View key={`${entry.source}-${entry.id}`}>
              <ScanLogRow entry={entry} onPress={() => openEntry(entry)} />
              {index < group.entries.length - 1 ? <Separator inset={48} /> : null}
            </View>
          ))}
        </Section>
      ))}
      {items.length < total ? (
        <ActionButton
          label={t("scanLogLoadMore")}
          icon="arrow.down.circle"
          busy={loadingMore}
          onPress={() => void loadMore()}
        />
      ) : null}
    </TitledPage>
  );
}

function searchableEntryText(entry: ScanLogEntry, t: ReturnType<typeof useLocale>["t"]): string {
  const subject = [entry.subjectName, entry.subjectSurname].filter(Boolean).join(" ");
  const sourceLabel =
    entry.source === "accreditation"
      ? t("scannerAccreditation")
      : entry.source === "door"
        ? t("scannerPresence")
        : t("scannerActivity");
  return [
    subject,
    entry.subjectUserId,
    sourceLabel,
    contextLabel(entry, t),
    methodLabel(entry, t),
    entry.detail,
    entry.activityName,
    entry.doorKind,
    entry.doorLocation,
    entry.badgeId,
    entry.notes,
    entry.occurredAt,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

function ScanLogRow({ entry, onPress }: { entry: ScanLogEntry; onPress: () => void }) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { language, t } = useLocale();
  const subject =
    [entry.subjectName, entry.subjectSurname].filter(Boolean).join(" ") ||
    t("scanLogUnknownPerson", { id: String(entry.subjectUserId) });
  const sourceLabel =
    entry.source === "accreditation"
      ? t("scannerAccreditation")
      : entry.source === "door"
        ? t("scannerPresence")
        : t("scannerActivity");
  const context = contextLabel(entry, t);
  const method = methodLabel(entry, t);

  return (
    <PressableFeedback
      feedback="row"
      accessibilityHint={t("scanLogOpenProfile")}
      accessibilityLabel={`${subject}, ${sourceLabel}, ${context}`}
      accessibilityRole="button"
      onPress={onPress}
      style={{ gap: 7, paddingHorizontal: 16, paddingVertical: 14 }}
    >
      <View style={{ alignItems: "center", flexDirection: "row", gap: 12 }}>
        <SymbolView
          accessible={false}
          name={SOURCE_ICON[entry.source]}
          size={20}
          tintColor={colors.accent}
        />
        <TitleLine
          gap={12}
          style={{ flex: 1 }}
          trailing={
            <Text
              style={{
                ...type.caption,
                color: colors.secondaryLabel,
                fontVariant: ["tabular-nums"],
              }}
            >
              {formatTime(entry.occurredAt, language)}
            </Text>
          }
        >
          <Text
            selectable={accessibilityText || SELECTABLE_WHEN_CUT}
            numberOfLines={accessibilityText ? undefined : 1}
            style={{ ...type.callout, color: colors.label, fontWeight: "700" }}
          >
            {subject}
          </Text>
        </TitleLine>
        <SymbolView
          name="chevron.right"
          tintColor={colors.tertiaryLabel}
          size={13}
          accessible={false}
        />
      </View>
      <Text
        numberOfLines={1}
        style={{ ...type.compact, color: colors.secondaryLabel, paddingLeft: 32 }}
      >
        {sourceLabel}, {context}
      </Text>
      {method ? (
        <Text
          numberOfLines={1}
          style={{ ...type.caption, color: colors.secondaryLabel, paddingLeft: 32 }}
        >
          {method}
        </Text>
      ) : null}
      {entry.notes ? (
        <Text
          numberOfLines={1}
          selectable={SELECTABLE_WHEN_CUT}
          style={{ ...type.caption, color: colors.secondaryLabel, paddingLeft: 32 }}
        >
          {entry.notes}
        </Text>
      ) : null}
    </PressableFeedback>
  );
}

function contextLabel(entry: ScanLogEntry, t: ReturnType<typeof useLocale>["t"]): string {
  if (entry.source === "activity") {
    const activity = entry.activityName ?? entry.detail ?? t("scanLogUnknownActivity");
    return [activity, scheduleTypeMeta(entry.activityCategory, t)].filter(Boolean).join(", ");
  }
  if (entry.source === "door") {
    const direction = entry.doorKind === "out" ? t("scannerOut") : t("scannerIn");
    return entry.doorLocation ? `${direction}, ${entry.doorLocation}` : direction;
  }
  return entry.badgeId ? `${t("scanLogBadge")} ${entry.badgeId}` : t("scanLogAccreditation");
}

function methodLabel(entry: ScanLogEntry, t: ReturnType<typeof useLocale>["t"]): string | null {
  if (entry.source !== "accreditation" || !entry.method) return null;
  const method =
    entry.method === "qr"
      ? t("scanLogMethodQr")
      : entry.method === "nfc"
        ? t("scanLogMethodNfc")
        : t("scanLogMethodManual");
  return entry.badgeId ? `${method}, ${t("scanLogBadge")} ${entry.badgeId}` : method;
}

function formatTime(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return formatDeviceClock(date, language, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}
