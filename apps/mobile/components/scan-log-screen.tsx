import {
  type Href,
  useLocalSearchParams,
  useNavigation,
  usePathname,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { HeaderBackButton } from "@/components/header-back-button";
import { ActionButton, Section, Separator } from "@/components/native-ui";
import { nativeStackScreenOptions, safeBack } from "@/components/navigation";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { formatDeviceClock } from "@/lib/clock-options";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { fetchScanLog, type ScanLogEntry } from "@/lib/scan-log";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { type } from "@/theme";
import { colors } from "@/theme/colors";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { useOperatorListColumn } from "@/theme/layout-screens";

const PAGE_SIZE = 30;

const SOURCE_ICON: Record<ScanLogEntry["source"], SymbolViewProps["name"]> = {
  accreditation: "person.badge.key.fill",
  door: "door.left.hand.open",
  activity: "list.bullet.rectangle",
};

function dayKey(iso: string): string {
  return typeof iso === "string" ? iso.slice(0, 10) : "";
}

function dayHeading(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(iso) === dayKey(today.toISOString())) return "today";
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return "yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "long" });
}

export function ScanLogScreen() {
  const listColumn = useOperatorListColumn();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const navigation = useNavigation();
  const pathname = usePathname();
  const router = useRouter();
  const [coldLink] = useState(() => !router.canGoBack());
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ScanLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failedOffset, setFailedOffset] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const scrollRef = useRef<ScrollView>(null);

  const trueTop = useTrueTopScroll(scrollRef);

  const origin = Array.isArray(from) ? from[0] : from;
  const fallbackRoute: Href =
    origin === "statistics"
      ? "/others/statistics"
      : origin === "scanner" || pathname.includes("/scan/")
        ? "/(tabs)/scan"
        : "/(tabs)/others/account";

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t("scanLogTitle"),
      headerShown: true,
      headerLargeTitle: true,
      headerBackButtonDisplayMode: "minimal",
      // The history can also be opened from a notification or a restored
      // deep link. Keep the native circular back item when there is a stack
      // entry to pop; otherwise use an equivalent safe back action.
      // Android draws its glass back circle as `headerLeft` instead (H55).
      headerBackVisible: process.env.EXPO_OS === "ios" && !coldLink,
      headerLeft: coldLink
        ? () => <HeaderBackButton onPress={() => safeBack(router, fallbackRoute)} />
        : nativeStackScreenOptions.headerLeft,
      headerSearchBarOptions: {
        placeholder: t("scanLogSearchPlaceholder"),
        autoCapitalize: "none",
        hideWhenScrolling: true,
        allowToolbarIntegration: false,
        placement: "integratedButton",
        ...searchBarTextHandlers(setQuery),
      },
    });
  }, [coldLink, fallbackRoute, navigation, router, t]);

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
      setError(cause instanceof Error ? cause : new Error("Failed to load scan history"));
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
      setError(cause instanceof Error ? cause : new Error("Failed to load scan history"));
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

  if (loading && items.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <RequestFeedback loading />
      </View>
    );
  }

  if (error && items.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 16 }}>
        <RequestFeedback error={error} onRetry={() => void reload()} />
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <View
        style={{ alignItems: "center", flex: 1, gap: 10, justifyContent: "center", padding: 32 }}
      >
        <SymbolView
          accessible={false}
          name="clock.arrow.circlepath"
          size={36}
          tintColor={colors.tertiaryLabel}
        />
        <Text style={{ ...type.subhead, color: colors.secondaryLabel, textAlign: "center" }}>
          {t("scanLogEmpty")}
        </Text>
      </View>
    );
  }

  const groups: { heading: string; entries: ScanLogEntry[] }[] = [];
  for (const entry of filteredItems) {
    const heading = dayHeading(entry.occurredAt);
    const last = groups[groups.length - 1];
    if (last?.heading === heading) last.entries.push(entry);
    else groups.push({ heading, entries: [entry] });
  }

  return (
    <ScrollView
      refreshControl={<AppRefreshControl refreshing={loading} onRefresh={() => void reload()} />}
      ref={scrollRef}
      {...trueTop.scrollProps}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        ...listColumn,
        gap: 20,
        paddingTop: 16,
        paddingBottom: Math.max(32, tabBarBottomInset + 16),
      }}
    >
      <Text
        style={{
          ...type.subhead,
          color: colors.secondaryLabel,
          lineHeight: 21,
          paddingHorizontal: 4,
        }}
      >
        {t("scanLogDescription")}
      </Text>
      {error ? (
        <RequestFeedback
          error={error}
          onRetry={() => void (failedOffset === 0 ? reload() : loadMore())}
        />
      ) : null}
      {filteredItems.length === 0 && !error ? (
        <View style={{ alignItems: "center", gap: 8, paddingHorizontal: 24, paddingVertical: 36 }}>
          <SymbolView
            accessible={false}
            name="magnifyingglass"
            size={28}
            tintColor={colors.tertiaryLabel}
          />
          <Text
            accessibilityRole="header"
            style={{
              color: colors.label,
              ...type.headline,
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {t("scanLogNoMatches")}
          </Text>
          <Text
            style={{
              ...type.compact,
              color: colors.secondaryLabel,

              lineHeight: 20,
              textAlign: "center",
            }}
          >
            {t("scanLogNoMatchesDescription")}
          </Text>
        </View>
      ) : null}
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
    </ScrollView>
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
    entry.activityCategory,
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
  const { t } = useLocale();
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
              {formatTime(entry.occurredAt)}
            </Text>
          }
        >
          <Text
            selectable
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
          selectable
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
    return entry.activityCategory ? `${activity}, ${entry.activityCategory}` : activity;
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

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return formatDeviceClock(date, undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}
