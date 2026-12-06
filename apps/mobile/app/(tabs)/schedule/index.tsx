import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import Stack from "expo-router/stack";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type GestureResponderEvent,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import {
  GestureDetector,
  type NativeGesture,
  useNativeGesture,
} from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  EmptyState,
  LegacyHeaderIconButton,
  LegacyScreenHeader,
  StatusPill,
} from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScheduleDetailScreen } from "@/components/schedule-detail-screen";
import {
  type AudienceFilterValue,
  useScheduleFilterMenu,
} from "@/components/schedule-filter-button";
import {
  ScheduleFormModal,
  scheduleItemToForm,
  scheduleItemToTranslations,
} from "@/components/schedule-form-modal";
import { ScheduleSwipeRow } from "@/components/schedule-swipe-row";
import { ScrollEdgeContainer } from "@/components/scroll-edge-container";
import { SearchField } from "@/components/searchable-picker";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView } from "@/components/symbol";
import { SystemBlur } from "@/components/system-blur";
import { alert } from "@/lib/alert";
import { ApiError } from "@/lib/api";
import { isIPadAppOnMac } from "@/lib/apple-platform";
import { eventDayKey, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useBookCrease } from "@/lib/fold-region";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { isTransientError } from "@/lib/offline-error";
import { badgeFitsBesideTitle, resolveListPaneWidth } from "@/lib/pane-width";
import {
  useRouterTabBarBottomInset,
  useRouterTabBarScrollBottomInset,
} from "@/lib/router-tabs-inset";
import {
  type AdminScheduleItem,
  addScheduleOwner,
  createScheduleItem,
  deleteScheduleItem,
  fetchAdminSchedule,
  fetchPublicSchedule,
  resolveScheduleText,
  SCHEDULE_FRESH_MS,
  SCHEDULE_POLL_MS,
  type ScheduleInput,
  type ScheduleItem,
  scheduleTypeLabel,
  updateScheduleItem,
  upsertScheduleItem,
} from "@/lib/schedule";
import { fixedScrollHeaderOptions, screenTitleElement } from "@/lib/screen-header-options";
import { canManageSchedule, canReadFullSchedule } from "@/lib/tabs";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useCachedApi } from "@/lib/use-cached-api";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { itemCategory, useScheduleNotifications } from "@/lib/use-schedule-notifications";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { useUnreadNotificationCount } from "@/lib/use-unread-notifications";
import { listDetailLayout, maxContentWidth } from "@/lib/window-size";
import { colors, isAccessibilityTextSize, radius, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, CHROME_MIN_FONT_SCALE } from "@/theme/dynamic-type";
import {
  SCREEN_TITLE,
  SCREEN_TITLE_CENTER,
  TWO_PANE_BAND,
  twoPaneBandHeight,
} from "@/theme/screen-title";

type NowMarker = { kind: "now"; id: string };
type ItemRow = ScheduleItem & { kind: "item"; active: boolean };
type SectionRow = ItemRow | NowMarker;

interface ScheduleSection {
  key: string;
  title: string;
  data: SectionRow[];
}

const DETAIL_MAX_WIDTH = 760;
const DETAIL_TITLE_INSET = 20;
const NATIVE_ACTIONS_WIDTH = 280;
const SECTION_HEADER_HEIGHT = 34;
// Size + placement of the floating "add" button — the list's own bottom
// padding reserves this much space so its last card never renders behind it.
const FAB_SIZE = 52;
const FAB_MARGIN = 24;
// Short clearance above the tab bar: enough to keep the FAB tappable without
// making it float far up into the schedule content.
const FAB_BOTTOM_OFFSET = 4;

function ScheduleScrollGestureBoundary({
  enabled,
  gesture,
  children,
}: {
  enabled: boolean;
  gesture: NativeGesture;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}

function audienceMatches(item: ScheduleItem, selected: AudienceFilterValue[]): boolean {
  if (selected.length === 0) return true;
  if (item.audiences.length === 0) return selected.includes("staff");
  return item.audiences.some((audience) => selected.includes(audience));
}

/** A one-audience item needs the same visibility cue as a staff-only item. */
function scheduleAudienceOnlyBadge(
  item: ScheduleItem,
  t: ReturnType<typeof useLocale>["t"],
): string | null {
  if (item.audiences.length === 0) return t("scheduleStaffOnlyBadge");
  if (item.audiences.length !== 1) return null;

  switch (item.audiences[0]) {
    case "sponsor":
      return t("scheduleSponsorOnlyBadge");
    case "mentor":
      return t("scheduleMentorOnlyBadge");
    case "participant":
      return null;
  }
}

/** `query` is already trimmed and lowercased by the caller. */
function scheduleItemMatchesQuery(item: ScheduleItem, query: string): boolean {
  return (
    item.title.toLowerCase().includes(query) ||
    (item.description?.toLowerCase().includes(query) ?? false) ||
    (item.location?.toLowerCase().includes(query) ?? false)
  );
}

/** Participant schedule backed by the same public read model used on web. */
export default function ScheduleScreen() {
  useColorScheme();
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;
  const listRef = useRef<SectionList<SectionRow, ScheduleSection>>(null);
  const scrolledOnLoad = useRef(false);
  const scrollRetries = useRef(0);
  const scrollRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollAnimated = useRef(false);
  const navigation = useNavigation();
  const router = useRouter();
  const tabNavigation = navigation.getParent?.();
  const insets = useSafeAreaInsets();
  const tabBarBottomInset = useRouterTabBarBottomInset();
  const tabBarScrollBottomInset = useRouterTabBarScrollBottomInset();
  const canManage = canManageSchedule(me?.capabilities ?? []);
  const canReadFull = canReadFullSchedule(me?.capabilities ?? []);
  const scheduleScrollGuardEnabled = process.env.EXPO_OS === "android" && canManage;
  const scheduleScrollGesture = useNativeGesture({ enabled: scheduleScrollGuardEnabled });

  const focusedRef = useRef(false);
  const streamDownRef = useRef<() => boolean>(() => true);
  const whileFocused = useCallback(() => focusedRef.current && streamDownRef.current(), []);
  const { data, loading, error, staleSince, load, loadIfStale, setData } = useCachedApi(
    "schedule",
    fetchPublicSchedule,
    { pollMs: SCHEDULE_POLL_MS, pollWhen: whileFocused },
  );
  // Schedule edits arrive over the payload-free stream; the poll is only a
  // backup while that stream is disconnected.
  streamDownRef.current = useStreamRefresh(() => void load(), { publicContent: true });
  // H50 extension: resolve each item's title/description into the viewer's
  // language here so every downstream renderer keeps reading plain
  // item.title/item.description unchanged.
  const items = useMemo(
    () => (data ?? []).map((item) => ({ ...item, ...resolveScheduleText(item, language) })),
    [data, language],
  );
  const notifications = useScheduleNotifications(items);

  const [selectedKinds, setSelectedKinds] = useState<string[]>([]);
  const [selectedAudiences, setSelectedAudiences] = useState<AudienceFilterValue[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [legacySearchOpen, setLegacySearchOpen] = useState(false);
  const unreadCount = useUnreadNotificationCount();
  const bellIcon = unreadCount > 0 ? "bell.badge" : "bell";
  const bellLabel =
    unreadCount > 0 ? t("alertsOpenUnread", { count: String(unreadCount) }) : t("tabNotifications");
  const [formTarget, setFormTarget] = useState<"create" | ScheduleItem | null>(null);

  // Real Liquid Glass (iOS 26+) gets the native header below: the OS owns the
  // toolbar grouping and integrated search behavior. Earlier iOS and Android
  // keep the original hand-rolled header because it supports the shared
  // action pill and in-place search expansion.
  const glassAvailable = isRealLiquidGlassAvailable();
  const inlineMacSearch = isIPadAppOnMac();
  // An expanded window (an unfolded inner display in landscape) has room for the list and
  // an item side by side; narrower windows keep the pushed detail route.
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const detailBand = twoPaneBandHeight(fontScale);
  const crease = useBookCrease();
  const paneLayout = listDetailLayout(windowWidth, windowHeight, Platform.OS, crease);
  const twoPane = paneLayout.enabled;
  const insetListForNativeHeader = glassAvailable && !twoPane && !inlineMacSearch;
  const listWidth = resolveListPaneWidth(windowWidth, paneLayout, crease);
  const [detailPaneWidth, setDetailPaneWidth] = useState(0);
  const spaceAfterDetail = Math.max(0, detailPaneWidth - paneLayout.gutter - DETAIL_MAX_WIDTH);
  const titleTrailingPadding = glassAvailable
    ? Math.max(DETAIL_TITLE_INSET, NATIVE_ACTIONS_WIDTH - spaceAfterDetail)
    : DETAIL_TITLE_INSET;
  const listRowPadding = scheduleRowPadding(twoPane ? listWidth : windowWidth);
  const androidTopInset = useAndroidTopInset();
  const legacyTopInset = process.env.EXPO_OS === "ios" ? insets.top : androidTopInset;

  useLayoutEffect(() => {
    if (!glassAvailable) {
      navigation.setOptions({ headerShown: false });
      return;
    }
    navigation.setOptions({
      ...fixedScrollHeaderOptions(twoPane ? "" : t("tabSchedule")),
      ...(twoPane
        ? ({
            scrollEdgeEffects: { top: "hidden", bottom: "hidden", left: "hidden", right: "hidden" },
          } as const)
        : {}),
      // H47: activating integrated UIKit search crashes the iPad app on macOS.
      headerSearchBarOptions: inlineMacSearch
        ? undefined
        : {
            placeholder: t("scheduleSearchPlaceholder"),
            autoCapitalize: "none",
            hideWhenScrolling: true,
            allowToolbarIntegration: false,
            placement: "integratedButton",
            ...searchBarTextHandlers(setSearchQuery),
          },
    });
  }, [navigation, t, glassAvailable, twoPane, inlineMacSearch]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      // Coming back from an activity's detail needs no request: the stream reports changes.
      if (streamDownRef.current()) void load();
      else void loadIfStale(SCHEDULE_FRESH_MS);
      return () => {
        focusedRef.current = false;
      };
    }, [load, loadIfStale]),
  );

  useEffect(() => {
    void notifications.load();
  }, [notifications.load]);

  // Keeps the "now" line accurate without a full data reload.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const kinds = useMemo(
    () =>
      [
        ...new Set(items.map((item) => item.type).filter((type): type is string => Boolean(type))),
      ].sort((a, b) => a.localeCompare(b, language)),
    [items, language],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredItems = useMemo(
    () =>
      items.filter(
        (item) =>
          (selectedKinds.length === 0 || (item.type && selectedKinds.includes(item.type))) &&
          audienceMatches(item, selectedAudiences) &&
          (normalizedQuery === "" || scheduleItemMatchesQuery(item, normalizedQuery)),
      ),
    [items, selectedKinds, selectedAudiences, normalizedQuery],
  );

  const eventZone = useEventTimeZone();
  const todayKey = useMemo(() => eventDayKey(now, eventZone), [now, eventZone]);

  const sections = useMemo<ScheduleSection[]>(() => {
    const grouped = new Map<string, ScheduleItem[]>();
    for (const item of [...filteredItems].sort(
      (a, b) => safeTimestamp(a.startsAt) - safeTimestamp(b.startsAt),
    )) {
      const key = eventDayKey(item.startsAt, eventZone);
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    return [...grouped.entries()].map(([key, dayItems]) => {
      const activeItemIndex =
        key === todayKey
          ? dayItems.findIndex(
              (item) => safeTimestamp(item.startsAt) <= now && safeTimestamp(item.endsAt) >= now,
            )
          : -1;
      const rows: SectionRow[] = dayItems.map((item, index) => ({
        ...item,
        kind: "item" as const,
        active: Platform.OS !== "web" && index === activeItemIndex,
      }));
      if (key === todayKey && activeItemIndex === -1) {
        const markerIndex = dayItems.findIndex((item) => safeTimestamp(item.startsAt) > now);
        const insertAt = markerIndex === -1 ? rows.length : markerIndex;
        rows.splice(insertAt, 0, { kind: "now", id: "now-marker" });
      }
      return {
        key,
        data: rows,
        title: formatEventTime(
          dayItems[0].startsAt,
          language,
          { weekday: "long", month: "long", day: "numeric" },
          eventZone,
        ),
      };
    });
  }, [filteredItems, language, now, todayKey, eventZone]);

  // Jumps straight to "what's happening now" (or the marker between cards)
  // instead of opening at the beginning of a multi-day schedule. Reused below
  // both for the initial mount and for re-triggering on tab (re)selection —
  // custom tab presses fire "tabPress" whether or not this tab was already
  // focused, so the listener below covers both "switch back to Schedule" and
  // "tap Schedule again while already on it".
  // `animated` is false on mount — the list should simply *open* on the active
  // card, and animating from a position the user never saw just looks like a
  // glitch — but true on a tab press, where the user is already looking at the
  // list and needs to follow where it travels to.
  const scrollToActive = useCallback(
    (animated = false) => {
      const sectionIndex = sections.findIndex((section) => section.key === todayKey);
      if (sectionIndex === -1) return;
      const rows = sections[sectionIndex].data;
      let rowIndex = rows.findIndex((row) => row.kind === "item" && row.active);
      if (rowIndex === -1) rowIndex = rows.findIndex((row) => row.kind === "now");
      if (rowIndex === -1) return;
      scrollAnimated.current = animated;
      requestAnimationFrame(() => {
        listRef.current?.scrollToLocation({
          sectionIndex,
          // scrollToLocation counts the (sticky) section header as itemIndex 0,
          // so the row at data index N lives at itemIndex N + 1. Passing the raw
          // data index lands one card above the active one.
          itemIndex: rowIndex + 1,
          viewOffset: insetListForNativeHeader ? nativeHeaderHeight + 8 : 80,
          animated,
        });
      });
    },
    [sections, todayKey, insetListForNativeHeader, nativeHeaderHeight],
  );

  // scrollToLocation is a silent no-op whenever the target sits past the list's
  // highest *measured* row: these cards are variable-height so there's no
  // getItemLayout, and VirtualizedList only measures what it has rendered —
  // initially just initialNumToRender rows at offset 0. Retrying alone never
  // fixes that, because a list that never moves never measures anything new.
  // So jump to the estimated offset first (that drags the render window over
  // the target and gets it measured) and only then re-issue the exact scroll.
  // The counter is reset wherever a *fresh* scroll is kicked off (mount, tab
  // press) so each of those gets its own budget.
  function retryScrollToActive(info: { averageItemLength: number; index: number }) {
    if (scrollRetries.current >= 5) return;
    scrollRetries.current += 1;
    // The estimated jump is a measurement trick, never animated: it lands on a
    // guess, and the exact scroll right after would fight the animation.
    listRef.current
      ?.getScrollResponder()
      ?.scrollTo({ y: Math.max(0, info.averageItemLength * info.index - 80), animated: false });
    if (scrollRetryTimer.current) clearTimeout(scrollRetryTimer.current);
    scrollRetryTimer.current = setTimeout(() => scrollToActive(scrollAnimated.current), 120);
  }

  useEffect(
    () => () => {
      if (scrollRetryTimer.current) clearTimeout(scrollRetryTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (scrolledOnLoad.current || loading || sections.length === 0) return;
    scrolledOnLoad.current = true;
    scrollRetries.current = 0;
    scrollToActive();
  }, [sections, scrollToActive, loading]);

  // Mirrors expo-router's own bundled `useScrollToTop`. The tab navigator emits
  // "tabPress" from the parent tab navigation, so the listener belongs there
  // rather than on this screen's nested Stack navigation.
  //
  // The event is emitted *before* the tab switch is dispatched, which is what
  // makes the isFocused() check below mean "Schedule was already the open tab":
  // coming back from another tab leaves the list where you left it, and only a
  // second press on an already-open Schedule scrolls back to the active card.
  useEffect(() => {
    // "tabPress" isn't part of the generic event map expo-router's
    // `useNavigation()` exposes, hence the narrow cast rather than `any`.
    const tabAware = (tabNavigation ?? navigation) as unknown as {
      addListener: (type: "tabPress", callback: () => void) => () => void;
    };
    return tabAware.addListener("tabPress", () => {
      if (!navigation.isFocused()) return;
      scrollRetries.current = 0;
      scrollToActive(true);
    });
  }, [navigation, scrollToActive, tabNavigation]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function toggleKind(kind: string) {
    void haptic("selection");
    setSelectedKinds((current) =>
      current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind],
    );
  }

  function toggleAudience(audience: AudienceFilterValue) {
    void haptic("selection");
    setSelectedAudiences((current) =>
      current.includes(audience) ? current.filter((a) => a !== audience) : [...current, audience],
    );
  }

  async function deleteEntry(item: ScheduleItem) {
    try {
      await deleteScheduleItem(item.id);
      await load();
    } catch {
      alert(t("scheduleDeleteError"));
    }
  }

  // H51/H59: the bell opens Alerts (inbox, reminders, preferences) on this stack.
  function openAlerts() {
    router.push("/(tabs)/schedule/alerts");
  }

  function confirmDelete(item: ScheduleItem) {
    alert(t("scheduleDeleteConfirmTitle"), t("scheduleDeleteConfirmMessage"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("scheduleDelete"),
        style: "destructive",
        onPress: () => void deleteEntry(item),
      },
    ]);
  }

  async function submitForm(
    values: ScheduleInput,
    pendingOwners: ({ userId: number } | { freeTextName: string })[],
  ): Promise<AdminScheduleItem> {
    let result: AdminScheduleItem;
    if (formTarget === "create") {
      const created = await createScheduleItem(values);
      for (const input of pendingOwners) await addScheduleOwner(created.id, input);
      result = created;
    } else if (formTarget) {
      result = await updateScheduleItem(formTarget.id, values);
    } else {
      throw new Error("No schedule form target");
    }
    return result;
  }

  function finishFormSave(updated: AdminScheduleItem) {
    setData((current) => upsertScheduleItem(current, updated));
    setFormTarget(null);
  }

  const scheduleFilter = useScheduleFilterMenu({
    kinds,
    selectedKinds,
    onToggleKind: toggleKind,
    showAudience: canReadFull,
    selectedAudiences,
    onToggleAudience: toggleAudience,
    onClear: () => {
      setSelectedKinds([]);
      setSelectedAudiences([]);
    },
  });

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editSignal, setEditSignal] = useState(0);
  const [detailOffset, setDetailOffset] = useState(0);
  const selectedTitle = filteredItems.find((entry) => entry.id === selectedId)?.title ?? null;
  // A two-pane window opens on the first activity, like Mail or Notes, instead of an empty pane;
  // a selection that a filter or an edit removed falls back to the first one too.
  const firstItemId = filteredItems[0]?.id ?? null;
  const selectedVisible = filteredItems.some((entry) => entry.id === selectedId);
  useEffect(() => {
    if (twoPane && !selectedVisible && firstItemId !== null) setSelectedId(firstItemId);
  }, [twoPane, selectedVisible, firstItemId]);
  const selectionValue = useMemo(
    () => ({ selectedId, select: setSelectedId, paneWidth: listWidth }),
    [selectedId, listWidth],
  );

  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      {!glassAvailable ? (
        <LegacyScreenHeader
          actions={
            <View style={{ alignItems: "center", flexDirection: "row", gap: 8 }}>
              <GlassView
                colorScheme="auto"
                glassEffectStyle="regular"
                isInteractive
                style={{
                  alignItems: "center",
                  borderRadius: radius.full,
                  flexDirection: "row",
                  height: 44,
                }}
              >
                <LegacyHeaderIconButton
                  icon={bellIcon}
                  accessibilityLabel={bellLabel}
                  tintColor={unreadCount > 0 ? colors.accent : colors.label}
                  onPress={openAlerts}
                />
              </GlassView>
              {scheduleFilter}
            </View>
          }
          cancelLabel={t("cancel")}
          onCloseSearch={() => {
            setLegacySearchOpen(false);
            setSearchQuery("");
          }}
          onOpenSearch={() => setLegacySearchOpen(true)}
          onSearchQueryChange={setSearchQuery}
          searchLabel={t("scheduleSearch")}
          searchOpen={legacySearchOpen}
          searchPlaceholder={t("scheduleSearchPlaceholder")}
          searchQuery={searchQuery}
          // Two panes draw their own titles in each column's band.
          title={twoPane ? "" : t("tabSchedule")}
          topInset={legacyTopInset}
        />
      ) : null}
      {canManage && !glassAvailable ? (
        <GlassView
          colorScheme="auto"
          glassEffectStyle="regular"
          isInteractive
          style={{
            borderRadius: radius.full,
            bottom: tabBarBottomInset + FAB_BOTTOM_OFFSET,
            height: FAB_SIZE,
            position: "absolute",
            right: FAB_MARGIN,
            width: FAB_SIZE,
            zIndex: 10,
          }}
        >
          <Pressable
            accessibilityLabel={t("scheduleAdd")}
            accessibilityRole="button"
            onPress={() => setFormTarget("create")}
            style={{ alignItems: "center", flex: 1, justifyContent: "center" }}
          >
            <SymbolView name="plus" tintColor={colors.label} size={20} weight="semibold" />
          </Pressable>
        </GlassView>
      ) : null}
      <ScheduleSelectionContext.Provider value={twoPane ? selectionValue : null}>
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View
            style={{
              flex: twoPane ? 0 : 1,
              paddingTop: glassAvailable && inlineMacSearch && !twoPane ? nativeHeaderHeight : 0,
              width: twoPane ? listWidth : undefined,
            }}
          >
            {twoPane ? (
              // The list's own top band, in the page color: the dates and cards stop at its
              // bottom edge, the way they stop under the bar on a phone.
              <View
                pointerEvents="none"
                style={{
                  backgroundColor: colors.background,
                  minHeight: TWO_PANE_BAND,
                  paddingBottom: 7.5,
                  paddingHorizontal: listRowPadding,
                  paddingTop: SCREEN_TITLE_CENTER - SCREEN_TITLE.lineHeight / 2,
                }}
              >
                <Text accessibilityRole="header" style={{ color: colors.label, ...SCREEN_TITLE }}>
                  {t("tabSchedule")}
                </Text>
              </View>
            ) : null}
            {glassAvailable && inlineMacSearch && legacySearchOpen ? (
              <View style={{ paddingHorizontal: listRowPadding, paddingVertical: 8 }}>
                <SearchField
                  autoFocus
                  placeholder={t("scheduleSearchPlaceholder")}
                  value={searchQuery}
                  onChange={setSearchQuery}
                />
              </View>
            ) : null}
            <ScheduleScrollGestureBoundary
              enabled={scheduleScrollGuardEnabled}
              gesture={scheduleScrollGesture}
            >
              <SectionList
                ref={listRef}
                sections={sections}
                keyExtractor={(row) => (row.kind === "now" ? row.id : String(row.id))}
                contentInsetAdjustmentBehavior={twoPane || glassAvailable ? "never" : "automatic"}
                contentInset={
                  insetListForNativeHeader ? { top: nativeHeaderHeight, bottom: 0 } : undefined
                }
                contentOffset={
                  insetListForNativeHeader ? { x: 0, y: -nativeHeaderHeight } : undefined
                }
                contentContainerStyle={{
                  flexGrow: 1,
                  // Exactly clears the FAB (its own offset + height + a small gap) —
                  // was previously adding `insets.bottom` a second time on top of an
                  // already-inset-aware FAB offset, which let the list scroll well
                  // past the last card into empty space.
                  paddingBottom: canManage
                    ? tabBarScrollBottomInset + FAB_BOTTOM_OFFSET + FAB_SIZE + 16
                    : tabBarScrollBottomInset + 16,
                }}
                refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                stickySectionHeadersEnabled
                onScrollToIndexFailed={(info) => retryScrollToActive(info)}
                ListHeaderComponent={
                  <View style={{ gap: 8 }}>
                    <StaleDataBanner updatedAt={staleSince} />
                    {notifications.error ? (
                      <RequestFeedback
                        error={notifications.error}
                        message={t("scheduleReminderError")}
                        onRetry={notifications.retry}
                        retrying={notifications.savingKey !== null}
                      />
                    ) : null}
                  </View>
                }
                ListHeaderComponentStyle={{ paddingHorizontal: listRowPadding, paddingTop: 8 }}
                ListEmptyComponent={
                  loading ? (
                    <RequestFeedback loading />
                  ) : error ? (
                    <RequestFeedback error={error} onRetry={() => void load()} />
                  ) : items.length > 0 ? (
                    <NoResultsState
                      onClear={
                        selectedKinds.length > 0 || selectedAudiences.length > 0
                          ? () => {
                              setSelectedKinds([]);
                              setSelectedAudiences([]);
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <EmptyState
                      icon="calendar.badge.clock"
                      title={t("scheduleEmptyTitle")}
                      description={t("scheduleEmpty")}
                    />
                  )
                }
                renderSectionHeader={({ section }) => (
                  <ScrollEdgeContainer
                    title={section.title}
                    horizontalInset={listRowPadding}
                    style={{
                      backgroundColor:
                        glassAvailable && !twoPane ? colors.transparent : colors.background,
                      height: SECTION_HEADER_HEIGHT,
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      selectable
                      accessibilityRole="header"
                      style={{
                        color: colors.secondaryLabel,
                        fontSize: type.footnote.fontSize,
                        fontWeight: "600",
                        paddingHorizontal: listRowPadding,
                      }}
                    >
                      {section.title}
                    </Text>
                  </ScrollEdgeContainer>
                )}
                renderItem={({ item, index, section }) =>
                  item.kind === "now" ? (
                    <View style={{ paddingHorizontal: listRowPadding, paddingVertical: 12 }}>
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                        <View style={{ width: TIMELINE_GUTTER_WIDTH, alignItems: "center" }}>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: colors.accent,
                              fontSize: type.footnote.fontSize,
                              fontVariant: ["tabular-nums"],
                              fontWeight: "700",
                            }}
                          >
                            {formatTime(now, language)}
                          </Text>
                        </View>
                        <View
                          style={{
                            backgroundColor: colors.accent,
                            flex: 1,
                            height: 2,
                            marginLeft: 8,
                          }}
                        />
                      </View>
                    </View>
                  ) : (
                    <ScheduleSwipeRow
                      enabled={canManage}
                      editLabel={t("scheduleEdit")}
                      deleteLabel={t("scheduleDelete")}
                      onEdit={() => setFormTarget(item)}
                      onDelete={() => confirmDelete(item)}
                      scrollGesture={scheduleScrollGuardEnabled ? scheduleScrollGesture : undefined}
                    >
                      <ScheduleCard
                        item={item}
                        active={item.active}
                        language={language}
                        last={index === section.data.length - 1}
                        reminderOn={
                          notifications.ready ? notifications.isEntrySubscribed(item) : null
                        }
                        reminderBusy={notifications.savingKey === itemCategory(item.id)}
                        onToggleReminder={() => void notifications.toggleEntry(item)}
                      />
                    </ScheduleSwipeRow>
                  )
                }
              />
            </ScheduleScrollGestureBoundary>
          </View>
          {twoPane ? (
            <View
              onLayout={({ nativeEvent }) => setDetailPaneWidth(nativeEvent.layout.width)}
              style={{
                borderLeftColor: colors.separator,
                borderLeftWidth: StyleSheet.hairlineWidth,
                flex: 1,
                paddingLeft: paneLayout.gutter,
              }}
            >
              <View
                style={{
                  alignSelf: "flex-start",
                  flex: 1,
                  maxWidth: DETAIL_MAX_WIDTH,
                  width: "100%",
                }}
              >
                {selectedId !== null && selectedVisible ? (
                  <ScheduleDetailScreen
                    editSignal={editSignal}
                    embedded
                    id={String(selectedId)}
                    onScrollOffset={setDetailOffset}
                    topInset={detailBand}
                  />
                ) : (
                  <EmptyState icon="calendar" title={t("scheduleDetails")} />
                )}
                {/* The detail's own top band: the activity's name, with a backing that fades in as
                  the content scrolls under it. */}
                <View
                  pointerEvents="none"
                  style={{
                    height: detailBand,
                    left: 0,
                    paddingLeft: DETAIL_TITLE_INSET,
                    paddingTop: SCREEN_TITLE_CENTER - SCREEN_TITLE.lineHeight / 2,
                    paddingRight: titleTrailingPadding,
                    position: "absolute",
                    right: 0,
                    top: 0,
                  }}
                >
                  <View
                    style={{
                      bottom: 0,
                      left: 0,
                      opacity: Math.min(1, Math.max(0, detailOffset / 16)),
                      position: "absolute",
                      right: 0,
                      top: 0,
                    }}
                  >
                    <SystemBlur />
                  </View>
                  <Text
                    accessibilityRole="header"
                    numberOfLines={1}
                    maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                    adjustsFontSizeToFit
                    minimumFontScale={CHROME_MIN_FONT_SCALE}
                    style={{ color: colors.label, ...SCREEN_TITLE }}
                  >
                    {selectedTitle ?? ""}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </ScheduleSelectionContext.Provider>
      {glassAvailable && !twoPane ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.View hidesSharedBackground>
            {screenTitleElement(t("tabSchedule"))}
          </Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : null}
      {glassAvailable ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon={bellIcon} accessibilityLabel={bellLabel} onPress={openAlerts}>
            {unreadCount > 0 ? (
              <Stack.Toolbar.Badge>
                {unreadCount > 99 ? "99+" : String(unreadCount)}
              </Stack.Toolbar.Badge>
            ) : null}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.View hidesSharedBackground>{scheduleFilter}</Stack.Toolbar.View>
          {canManage ? (
            <Stack.Toolbar.Button
              icon="plus"
              accessibilityLabel={t("scheduleAdd")}
              onPress={() => setFormTarget("create")}
            />
          ) : null}
          {canManage && twoPane && selectedVisible ? (
            <Stack.Toolbar.Button
              icon="pencil"
              accessibilityLabel={t("scheduleEdit")}
              onPress={() => setEditSignal((count) => count + 1)}
            />
          ) : null}
          {inlineMacSearch ? (
            <Stack.Toolbar.Button
              icon={legacySearchOpen ? "xmark" : "magnifyingglass"}
              accessibilityLabel={t(legacySearchOpen ? "cancel" : "scheduleSearch")}
              onPress={() => {
                if (legacySearchOpen) setSearchQuery("");
                setLegacySearchOpen(!legacySearchOpen);
              }}
            />
          ) : null}
        </Stack.Toolbar>
      ) : null}

      {formTarget === "create" ? (
        <ScheduleFormModal
          visible
          onClose={() => setFormTarget(null)}
          onSaved={finishFormSave}
          onSubmit={submitForm}
        />
      ) : formTarget ? (
        <AdminScheduleFormLoader
          target={formTarget}
          onClose={() => setFormTarget(null)}
          onSaved={finishFormSave}
          onSubmit={submitForm}
        />
      ) : null}
    </View>
  );
}

/**
 * The public feed doesn't carry admin-only fields (visibility, publishAt,
 * contactNote, notes, owners), so editing an existing item loads the full
 * admin record once the form opens instead of prefilling with placeholders.
 */
function AdminScheduleFormLoader({
  target,
  onClose,
  onSubmit,
  onSaved,
}: {
  target: "create" | ScheduleItem | null;
  onClose: () => void;
  onSubmit: (
    values: ScheduleInput,
    pendingOwners: ({ userId: number } | { freeTextName: string })[],
  ) => Promise<AdminScheduleItem>;
  onSaved: (item: AdminScheduleItem) => void | Promise<void>;
}) {
  const { language } = useLocale();
  const targetId = target && target !== "create" ? target.id : null;
  const [item, setItem] = useState<AdminScheduleItem | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void attempt;
    if (targetId === null) return;
    let cancelled = false;
    void fetchAdminSchedule()
      .then((items) => {
        const match = items.find((candidate) => candidate.id === targetId);
        if (!match) throw new ApiError("Activity unavailable", 404);
        if (!cancelled) setItem(match);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause : new Error(String(cause)));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, targetId]);

  if (targetId === null) return null;
  const adminItem = item?.id === targetId ? item : null;
  return (
    <ScheduleFormModal
      visible
      onClose={onClose}
      initial={adminItem ? scheduleItemToForm(adminItem, language) : undefined}
      initialTranslations={adminItem ? scheduleItemToTranslations(adminItem, language) : undefined}
      scheduleId={targetId}
      initialOwners={adminItem?.owners}
      initialSpeakers={adminItem?.speakers?.map(({ userId, name }) => ({ userId, name }))}
      initialEnterpriseIds={adminItem?.enterprises?.map((company) => company.id)}
      placeholder={
        adminItem ? undefined : (
          <RequestFeedback
            loading={!error}
            error={error}
            onRetry={
              !isTransientError(error)
                ? undefined
                : () => {
                    setError(null);
                    setAttempt((current) => current + 1);
                  }
            }
          />
        )
      }
      onSaved={onSaved}
      onSubmit={onSubmit}
    />
  );
}

function safeTimestamp(value: string) {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : Number.MAX_SAFE_INTEGER;
}

function formatTime(timestamp: number, locale: string) {
  return formatEventTime(timestamp, locale, { hour: "2-digit", minute: "2-digit" });
}

// Space between a time label and the line that follows it — kept tight so
// the line reads as anchored to the label it belongs to.
const TIMELINE_GAP_AFTER_LABEL = 6;
// Space between a line and the time label that follows it — wider, so the
// upcoming time gets a beat of anticipation before it appears.
const TIMELINE_GAP_BEFORE_LABEL = 8;
// Fixed-length connector between one activity's end and the next one's start.
const TIMELINE_GAP_LINE_LENGTH = 12;
// Keep localized 12-hour labels and their meridiem on one line.
const TIMELINE_GUTTER_WIDTH = 76;

const COLLAPSED_TITLE_LINES = 2;
const COLLAPSED_DESCRIPTION_LINES = 2;

/**
 * Whether a card's text needs the collapsed-with-fade treatment. `numberOfLines`
 * clamps without telling us it did, and `onTextLayout` needs a real layout
 * pass, so we go by length: short entries render in full, long ones clamp
 * with a fade hint that there's more to read in the detail view (#374).
 */
export function isScheduleCardTruncated(item: Pick<ScheduleItem, "title" | "description">) {
  const description = item.description ?? "";
  return description.includes("\n") || description.length > 90 || item.title.length > 60;
}

const START_TIME_FLAG_RADIUS = 5;
const START_TIME_FLAG_PADDING_H = 6;
const START_TIME_FLAG_PADDING_V = 3;
const _START_TIME_FLAG_GAP = 6;

/** The badge marking the currently-active item's start time. */
function StartTimeFlag({ time }: { time: string }) {
  return (
    <View
      style={{
        backgroundColor: colors.accent,
        borderRadius: START_TIME_FLAG_RADIUS,
        paddingHorizontal: START_TIME_FLAG_PADDING_H,
        paddingVertical: START_TIME_FLAG_PADDING_V,
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          color: colors.accentText,
          fontSize: type.footnote.fontSize,
          fontVariant: ["tabular-nums"],
          fontWeight: "700",
          lineHeight: 16,
        }}
      >
        {time}
      </Text>
    </View>
  );
}

/** Set on an expanded window: opening an item fills the detail pane instead of pushing a route. */
const ScheduleSelectionContext = createContext<{
  selectedId: number | null;
  select: (id: number) => void;
  paneWidth: number;
} | null>(null);

// Card chrome around the title column: timeline gutter, its gap to the card, the card's border
// and padding, and the room the reminder bell takes on the right.
const CARD_CHROME_WIDTH = TIMELINE_GUTTER_WIDTH + 8 + 2 * 2 + 18 + 40;

/** Narrow list panes tighten the card's outer padding so the title keeps its room. */
function scheduleRowPadding(paneWidth: number): number {
  return paneWidth < 400 ? 12 : 16;
}

function ScheduleCard({
  item,
  active,
  language,
  last,
  reminderOn,
  reminderBusy,
  onToggleReminder,
}: {
  item: ScheduleItem;
  active: boolean;
  language: string;
  last: boolean;
  reminderOn: boolean | null;
  reminderBusy: boolean;
  onToggleReminder: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const selection = useContext(ScheduleSelectionContext);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const paneWidth = selection?.paneWidth ?? Math.min(windowWidth, maxContentWidth(windowWidth));
  const rowPadding = scheduleRowPadding(paneWidth);
  const badgeInline = badgeFitsBesideTitle(
    paneWidth - 2 * rowPadding - CARD_CHROME_WIDTH,
    isAccessibilityTextSize(fontScale),
  );
  const truncated = isScheduleCardTruncated(item);
  const audienceBadge = scheduleAudienceOnlyBadge(item, t);
  const startsAt = new Date(item.startsAt);
  const endsAt = new Date(item.endsAt);
  useEventTimeZone();
  const time = formatEventTime(startsAt, language, { hour: "2-digit", minute: "2-digit" });
  const end = formatEventTime(endsAt, language, { hour: "2-digit", minute: "2-digit" });

  function toggleReminder(event: GestureResponderEvent) {
    event.stopPropagation();
    onToggleReminder();
  }

  return (
    <View style={{ backgroundColor: colors.background, paddingHorizontal: rowPadding }}>
      <View style={{ flexDirection: "row" }}>
        {/* Purely visual — the card's accessibilityLabel below already announces
            the start and end times, so this column would otherwise double up. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ alignItems: "center", width: TIMELINE_GUTTER_WIDTH }}
        >
          {active ? (
            <View style={{ marginTop: TIMELINE_GAP_BEFORE_LABEL }}>
              <StartTimeFlag time={time} />
            </View>
          ) : (
            <Text
              numberOfLines={1}
              style={{
                color: colors.label,
                fontSize: type.subhead.fontSize,
                fontVariant: ["tabular-nums"],
                fontWeight: "600",
                marginTop: TIMELINE_GAP_BEFORE_LABEL,
              }}
            >
              {time}
            </Text>
          )}
          {/* Duration: start to end. */}
          <View
            style={{
              backgroundColor: colors.separator,
              flex: 1,
              marginTop: TIMELINE_GAP_AFTER_LABEL,
              width: 1,
            }}
          />
          <Text
            numberOfLines={1}
            style={{
              color: colors.secondaryLabel,
              fontSize: type.footnote.fontSize,
              fontVariant: ["tabular-nums"],
              fontWeight: "500",
              marginBottom: TIMELINE_GAP_AFTER_LABEL,
              marginTop: TIMELINE_GAP_BEFORE_LABEL,
            }}
          >
            {end}
          </Text>
        </View>
        <Pressable
          accessibilityLabel={[
            item.title,
            time,
            end,
            item.location,
            reminderOn === null
              ? null
              : t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", {
                  name: item.title,
                }),
          ]
            .filter(Boolean)
            .join(", ")}
          accessibilityRole="button"
          onPress={() =>
            selection
              ? selection.select(item.id)
              : router.push({
                  pathname: "/schedule/[id]",
                  params: { id: String(item.id), title: item.title },
                })
          }
          style={{
            backgroundColor: colors.surface,
            borderColor: selection?.selectedId === item.id ? colors.accent : "transparent",
            borderWidth: 2,
            borderCurve: "continuous",
            borderRadius: radius.container,
            flex: 1,
            marginLeft: 8,
            position: "relative",
          }}
        >
          {reminderOn !== null ? (
            <PressableFeedback
              feedback="opacity"
              accessibilityLabel={t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", {
                name: item.title,
              })}
              accessibilityRole="button"
              accessibilityState={{ selected: reminderOn, busy: reminderBusy }}
              disabled={reminderBusy}
              onPress={toggleReminder}
              hitSlop={{ bottom: 14, left: 14, right: 14, top: 14 }}
              style={{
                alignItems: "center",
                justifyContent: "center",
                height: 22,
                position: "absolute",
                right: 12,
                top: 12,
                width: 22,
              }}
            >
              <SymbolView
                name={reminderOn ? "bell.fill" : "bell"}
                tintColor={reminderOn ? colors.accent : colors.tertiaryLabel}
                size={19}
              />
            </PressableFeedback>
          ) : null}
          <View style={{ gap: 11, padding: 18, paddingRight: 40 }}>
            {/* A non-wrapping row: a wrapping row measured the title at its
                single-line height and clipped it as soon as it wrapped. */}
            <View
              style={{
                alignItems: "flex-start",
                flexDirection: badgeInline ? "row" : "column",
                gap: badgeInline ? 8 : 6,
              }}
            >
              <Text
                selectable
                numberOfLines={truncated ? COLLAPSED_TITLE_LINES : undefined}
                style={{
                  color: colors.label,
                  flex: badgeInline ? 1 : undefined,
                  flexShrink: 1,
                  fontSize: type.body.fontSize,
                  fontWeight: "700",
                  lineHeight: 22,
                }}
              >
                {item.title}
              </Text>
              {audienceBadge ? (
                <StatusPill tone="neutral" style={{ flexShrink: 0 }}>
                  {audienceBadge}
                </StatusPill>
              ) : item.visibility === "hidden" ? (
                <StatusPill tone="warning" style={{ flexShrink: 0 }}>
                  {t("scheduleDraftBadge")}
                </StatusPill>
              ) : null}
            </View>
            <View
              style={{
                alignItems: "center",
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              {item.type ? (
                <Text
                  style={{
                    alignSelf: "center",
                    color: colors.secondaryLabel,
                    fontSize: type.footnote.fontSize,
                    fontWeight: "600",
                  }}
                >
                  {scheduleTypeLabel(item.type, t)}
                </Text>
              ) : null}
              {item.type && item.location ? (
                <Text style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}>
                  ·
                </Text>
              ) : null}
              {item.location ? (
                <Text
                  selectable
                  numberOfLines={2}
                  style={{
                    color: colors.secondaryLabel,
                    flexShrink: 1,
                    fontSize: type.footnote.fontSize,
                  }}
                >
                  {item.location}
                </Text>
              ) : null}
            </View>
            {item.description ? (
              <Text
                selectable
                numberOfLines={truncated ? COLLAPSED_DESCRIPTION_LINES : undefined}
                style={{
                  color: colors.secondaryLabel,
                  fontSize: type.subhead.fontSize,
                  lineHeight: 21,
                }}
              >
                {item.description}
              </Text>
            ) : null}
          </View>
          {/* Where "show more" used to sit — the whole card now always opens
              the detail view instead of expanding in place. */}
          <SymbolView
            accessible={false}
            name="chevron.right"
            tintColor={colors.tertiaryLabel}
            size={13}
            style={{ bottom: 14, position: "absolute", right: 14 }}
          />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", height: TIMELINE_GAP_LINE_LENGTH }}>
        {/* Gap: this activity's end to the next one's start — same tone as
            the line inside the card above. */}
        {!last ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ alignItems: "center", width: TIMELINE_GUTTER_WIDTH }}
          >
            <View style={{ backgroundColor: colors.separator, flex: 1, width: 1 }} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
