import { scheduleTypeMeta } from "@hackos/shared/display-labels";
import { Link, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { NativeHeaderHeightMeasuredContext } from "expo-router/build/react-navigation/native-stack/utils/useAnimatedHeaderHeight";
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
  type SectionList,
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
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { FilterMenu } from "@/components/filter-menu";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import { HeaderInsetSectionList } from "@/components/header-inset-section-list";
import {
  EmptyState,
  LegacyHeaderIconButton,
  LegacyScreenHeader,
  StatusPill,
} from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { NATIVE_PANE_STACK, PaneNativeStack } from "@/components/pane-native-stack";
import { PanePlaceholder } from "@/components/pane-placeholder";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScheduleDetailScreen } from "@/components/schedule-detail-screen";
import { useScheduleFilterMenu } from "@/components/schedule-filter-menu";
import {
  ScheduleFormModal,
  scheduleItemToForm,
  scheduleItemToTranslations,
} from "@/components/schedule-form-modal";
import { ScheduleSwipeRow, SWIPE_ROW_MIN_HEIGHT } from "@/components/schedule-swipe-row";
import {
  COMPACT_TIMELINE_NODE,
  TIMELINE_NODE,
  TIMELINE_NODE_TOP,
  TimelineNode,
  TimelineRail,
} from "@/components/schedule-timeline";
import { ScrollEdgeContainer } from "@/components/scroll-edge-container";
import { SearchField } from "@/components/searchable-picker";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { useSwipeRowActions } from "@/components/swipe-action-row";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { alert } from "@/lib/alert";
import { ApiError } from "@/lib/api";
import { deviceUses24Hour } from "@/lib/clock-options";
import { eventDayKey, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { filterMenuBarItem, type PaneBarItem, withBarGaps } from "@/lib/pane-header-items";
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
  updateScheduleItem,
  upsertScheduleItem,
} from "@/lib/schedule";
import { useScheduleListPrefs } from "@/lib/schedule-list-prefs";
import { fixedScrollHeaderOptions, screenTitleElement } from "@/lib/screen-header-options";
import { showFailure } from "@/lib/show-failure";
import { markFirstScreenReady } from "@/lib/sign-in-reveal";
import { canManageSchedule, canScanActivities } from "@/lib/tabs";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useAnimatedPaneWidth } from "@/lib/use-animated-pane-width";
import { useCachedApi } from "@/lib/use-cached-api";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useNavigationOnce } from "@/lib/use-navigation-once";
import { itemCategory, useScheduleNotifications } from "@/lib/use-schedule-notifications";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { useUnreadNotificationCount } from "@/lib/use-unread-notifications";
import { useVerticalBarEdge } from "@/lib/vertical-bar-edge";
import { colors, isAccessibilityTextSize, radius, space, type } from "@/theme";
import { isIPadAppOnMac } from "@/theme/apple-platform";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { useBookCrease } from "@/theme/fold-region";
import { badgeFitsBesideTitle, resolveListPaneWidth } from "@/theme/pane-width";
import {
  SCREEN_TITLE,
  SCREEN_TITLE_CENTER,
  TWO_PANE_BAND,
  twoPaneBandHeight,
} from "@/theme/screen-title";
import { zIndex } from "@/theme/tokens";
import { listDetailLayout, maxContentWidth, windowSizeClass } from "@/theme/window-size";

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
const DAY_MS = 24 * 60 * 60 * 1000;
// Size + placement of the floating "add" button — the list's own bottom
// padding reserves this much space so its last card never renders behind it.
const FAB_SIZE = 52;
const FAB_MARGIN = 24;
// Short clearance above the tab bar: enough to keep the FAB tappable without
// making it float far up into the schedule content.
const FAB_BOTTOM_OFFSET = 4;

/**
 * `hidden`: the banded two-pane list stops at its own solid band, so UIKit's edge blur would only
 * smear the pinned date. `soft`: a pane's native bar blurs what scrolls under it, which the wrapper
 * around the list would otherwise hide from UIKit.
 */
function ScrollEdges({
  mode,
  children,
}: {
  mode: "hidden" | "soft" | null;
  children: NonNullable<ReactNode>;
}) {
  if (!mode || process.env.EXPO_OS !== "ios") return <>{children}</>;
  return (
    <ScrollViewMarker
      style={{ flex: 1 }}
      scrollEdgeEffects={
        mode === "soft"
          ? { top: "soft" }
          : { top: "hidden", bottom: "hidden", left: "hidden", right: "hidden" }
      }
    >
      {children}
    </ScrollViewMarker>
  );
}

/** `HeaderHeightContext` is only provided inside the pane's own screen. */
function PaneBarHeight({ onChange }: { onChange: (height: number) => void }) {
  const height = useContext(HeaderHeightContext) ?? 0;
  const measured = useContext(NativeHeaderHeightMeasuredContext);
  useEffect(() => {
    if (measured) onChange(height);
  }, [height, measured, onChange]);
  return null;
}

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

/** `query` is already trimmed and lowercased by the caller. */
function scheduleItemMatchesQuery(item: ScheduleItem, query: string): boolean {
  return (
    item.title.toLowerCase().includes(query) ||
    (item.description?.toLowerCase().includes(query) ?? false) ||
    (item.location?.toLowerCase().includes(query) ?? false)
  );
}

export default function ScheduleScreen() {
  useColorScheme();
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;
  const nativeHeaderMeasured = useContext(NativeHeaderHeightMeasuredContext);
  const listRef = useRef<SectionList<SectionRow, ScheduleSection>>(null);
  const positionedAtOffset = useRef<number | null>(null);
  const userScrolled = useRef(false);
  const initialScrollPending = useRef(false);
  const [initialPositioned, setInitialPositioned] = useState(false);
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
  const scheduleScrollGuardEnabled = process.env.EXPO_OS === "android" && canManage;
  const scheduleScrollGesture = useNativeGesture({ enabled: scheduleScrollGuardEnabled });

  const focusedRef = useRef(false);
  const streamDownRef = useRef<() => boolean>(() => true);
  const whileFocused = useCallback(() => focusedRef.current && streamDownRef.current(), []);
  const { data, loading, error, staleSince, load, loadIfStale, setData } = useCachedApi(
    "schedule",
    fetchPublicSchedule,
    // The stored agenda renders at once; the server read replaces it in place (H4).
    { cacheFirst: true, pollMs: SCHEDULE_POLL_MS, pollWhen: whileFocused },
  );
  // Schedule edits arrive over the payload-free stream; the poll is only a
  // backup while that stream is disconnected.
  streamDownRef.current = useStreamRefresh(() => void load(), { publicContent: true });
  // H50: resolved here so downstream renderers read plain title/description.
  const items = useMemo(
    () => (data ?? []).map((item) => ({ ...item, ...resolveScheduleText(item, language) })),
    [data, language],
  );
  const notifications = useScheduleNotifications(items);
  useEffect(() => {
    if (!loading) markFirstScreenReady();
  }, [loading]);

  const { prefs: listPrefs, update: updateListPrefs } = useScheduleListPrefs();
  const { kinds: selectedKinds, scannableOnly } = listPrefs;
  const canScan = canScanActivities(me?.capabilities ?? []);
  const [searchQuery, setSearchQuery] = useState("");
  const [legacySearchOpen, setLegacySearchOpen] = useState(false);
  const unreadCount = useUnreadNotificationCount();
  const bellIcon = unreadCount > 0 ? "bell.badge" : "bell";
  const bellLabel =
    unreadCount > 0 ? t("alertsOpenUnread", { count: String(unreadCount) }) : t("tabNotifications");
  const [formTarget, setFormTarget] = useState<"create" | ScheduleItem | null>(null);

  // Only real Liquid Glass (iOS 26+) has OS-owned toolbar grouping and integrated search;
  // elsewhere the drawn header supplies the action pill and in-place search.
  const glassAvailable = isRealLiquidGlassAvailable();
  const inlineMacSearch = isIPadAppOnMac();
  // An expanded window (an unfolded inner display in landscape) has room for the list and
  // an item side by side; narrower windows keep the pushed detail route.
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const detailBand = twoPaneBandHeight(fontScale);
  const crease = useBookCrease();
  // The vertical bar stacks the toolbar into the system's side column, where the pencil (the detail's Edit action) would touch its tabs.
  const barEdge = useVerticalBarEdge();
  const paneLayout = listDetailLayout(windowWidth, windowHeight, Platform.OS, crease);
  const twoPane = paneLayout.enabled;
  const compactTimeline = !twoPane && windowSizeClass(windowWidth) === "compact";
  const timeWidth =
    (deviceUses24Hour() === true ? 54 : TIME_WIDTH) *
    Math.min(fontScale, CHROME_MAX_FONT_SIZE_MULTIPLIER);
  const nativePane = twoPane && glassAvailable && NATIVE_PANE_STACK && !inlineMacSearch;
  // The pane's own bar reports its height from inside the pane, which is where sticky dates pin.
  const [paneBarHeight, setPaneBarHeight] = useState(0);
  const insetListForNativeHeader = glassAvailable && (nativePane || (!twoPane && !inlineMacSearch));
  const listHeaderHeight = nativePane ? paneBarHeight : nativeHeaderHeight;
  const listReady =
    !insetListForNativeHeader || (listHeaderHeight > 0 && (nativePane || nativeHeaderMeasured));
  const activeViewOffset = insetListForNativeHeader ? listHeaderHeight + 8 : 80;
  const latestActiveViewOffset = useRef(activeViewOffset);
  latestActiveViewOffset.current = activeViewOffset;
  const listInsetAdjustment = twoPane || glassAvailable ? "never" : "automatic";
  const listWidth = resolveListPaneWidth(windowWidth, paneLayout, crease);
  const listPaneStyle = useAnimatedPaneWidth(listWidth);
  const [detailPaneWidth, setDetailPaneWidth] = useState(0);
  const spaceAfterDetail = Math.max(0, detailPaneWidth - DETAIL_MAX_WIDTH);
  const titleTrailingPadding = glassAvailable
    ? Math.max(DETAIL_TITLE_INSET, NATIVE_ACTIONS_WIDTH - spaceAfterDetail)
    : DETAIL_TITLE_INSET;
  const listRowPadding = scheduleRowPadding(twoPane ? listWidth : windowWidth);
  const androidTopInset = useAndroidTopInset();
  const legacyTopInset = process.env.EXPO_OS === "ios" ? insets.top : androidTopInset;

  useLayoutEffect(() => {
    if (!glassAvailable || nativePane) {
      // Options merge: a search bar set while the window was still single-pane must not survive.
      navigation.setOptions({ headerSearchBarOptions: undefined, headerShown: false });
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
  }, [navigation, t, glassAvailable, twoPane, inlineMacSearch, nativePane]);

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
          (!scannableOnly || Boolean(item.requiresScan && item.activityId)) &&
          (normalizedQuery === "" || scheduleItemMatchesQuery(item, normalizedQuery)),
      ),
    [items, selectedKinds, normalizedQuery, scannableOnly],
  );

  const eventZone = useEventTimeZone();
  const todayKey = useMemo(() => eventDayKey(now, eventZone), [now, eventZone]);

  const sections = useMemo<ScheduleSection[]>(() => {
    const { sort } = listPrefs;
    const direction = sort.endsWith("desc") ? -1 : 1;
    const ordered = [...filteredItems].sort((a, b) =>
      sort.startsWith("title")
        ? direction * a.title.localeCompare(b.title, language)
        : direction * (safeTimestamp(a.startsAt) - safeTimestamp(b.startsAt)),
    );
    const grouped = new Map<string, ScheduleItem[]>();
    for (const item of ordered) {
      const key = eventDayKey(item.startsAt, eventZone);
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    const days = [...grouped.entries()].sort(
      ([a], [b]) => (sort === "time:desc" ? -1 : 1) * a.localeCompare(b),
    );
    return days.map(([key, dayItems]) => {
      // The "now" line only reads right while the day runs forward in time.
      const chronological = sort === "time:asc";
      const activeItemIndex =
        chronological && key === todayKey
          ? dayItems.findIndex(
              (item) => safeTimestamp(item.startsAt) <= now && safeTimestamp(item.endsAt) >= now,
            )
          : -1;
      const rows: SectionRow[] = dayItems.map((item, index) => ({
        ...item,
        kind: "item" as const,
        active: index === activeItemIndex,
      }));
      if (chronological && key === todayKey && activeItemIndex === -1) {
        const markerIndex = dayItems.findIndex((item) => safeTimestamp(item.startsAt) > now);
        const insertAt = markerIndex === -1 ? rows.length : markerIndex;
        rows.splice(insertAt, 0, { kind: "now", id: "now-marker" });
      }
      const date = formatEventTime(
        dayItems[0].startsAt,
        language,
        { weekday: "long", month: "long", day: "numeric" },
        eventZone,
      );
      const relative =
        key === todayKey
          ? t("scheduleToday")
          : key === eventDayKey(now + DAY_MS, eventZone)
            ? t("scheduleTomorrow")
            : null;
      return { key, data: rows, title: relative ? `${relative}, ${date}` : date };
    });
  }, [filteredItems, language, listPrefs, now, todayKey, eventZone, t]);

  // Also runs on tab (re)selection. Unanimated on mount so the list simply opens on the active
  // card; animated on a tab press so the user can follow where it travels.
  const scrollToActive = useCallback(
    (animated = false) => {
      const sectionIndex = sections.findIndex((section) => section.key === todayKey);
      if (sectionIndex === -1) {
        if (initialScrollPending.current) {
          initialScrollPending.current = false;
          setInitialPositioned(true);
        }
        return;
      }
      const rows = sections[sectionIndex].data;
      let rowIndex = rows.findIndex((row) => row.kind === "item" && row.active);
      if (rowIndex === -1) rowIndex = rows.findIndex((row) => row.kind === "now");
      if (rowIndex === -1) {
        if (initialScrollPending.current) {
          initialScrollPending.current = false;
          setInitialPositioned(true);
        }
        return;
      }
      scrollAnimated.current = animated;
      // Wait for the list and its rows to reach the native view hierarchy.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const retriesBeforeScroll = scrollRetries.current;
          listRef.current?.scrollToLocation({
            sectionIndex,
            // scrollToLocation counts the (sticky) section header as itemIndex 0,
            // so the row at data index N lives at itemIndex N + 1. Passing the raw
            // data index lands one card above the active one.
            itemIndex: rowIndex + 1,
            viewOffset: latestActiveViewOffset.current,
            animated,
          });
          if (initialScrollPending.current && scrollRetries.current === retriesBeforeScroll) {
            requestAnimationFrame(() => {
              initialScrollPending.current = false;
              setInitialPositioned(true);
            });
          }
        }),
      );
    },
    [sections, todayKey],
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
    if (scrollRetries.current >= 5) {
      initialScrollPending.current = false;
      setInitialPositioned(true);
      return;
    }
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
    if (!listReady || loading || sections.length === 0) return;
    // H47: UIKit first reports the bar without the status bar above it, so the opening position is
    // taken again when the height settles, until the person scrolls.
    const opened = positionedAtOffset.current !== null;
    if (opened && (userScrolled.current || positionedAtOffset.current === activeViewOffset)) return;
    positionedAtOffset.current = activeViewOffset;
    initialScrollPending.current = true;
    scrollRetries.current = 0;
    scrollToActive();
  }, [sections, scrollToActive, loading, listReady, activeViewOffset]);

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

  async function deleteEntry(item: ScheduleItem) {
    try {
      await deleteScheduleItem(item.id);
      await load();
    } catch (cause) {
      showFailure(cause, t("scheduleDeleteError"), () => void deleteEntry(item));
    }
  }

  // H51/H59
  const openAlerts = useCallback(() => {
    router.push("/(tabs)/schedule/alerts");
  }, [router]);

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

  function finishFormDelete(id: number) {
    setData((current) => current?.filter((item) => item.id !== id) ?? current);
    setFormTarget(null);
  }

  const scheduleFilter = useScheduleFilterMenu({
    kinds,
    prefs: listPrefs,
    onChange: updateListPrefs,
    showScannable: canScan,
  });

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editSignal, setEditSignal] = useState(0);
  const [detailOffset, setDetailOffset] = useState(0);
  const selectedTitle = filteredItems.find((entry) => entry.id === selectedId)?.title ?? null;
  // A two-pane window opens on the first activity, like Mail or Notes, instead of an empty pane;
  // a selection that a filter or an edit removed falls back to the first one too.
  const firstItemId = filteredItems[0]?.id ?? null;
  const selectedVisible = filteredItems.some((entry) => entry.id === selectedId);
  // An activity opened on its own screen before the window unfolded arrives as `select`.
  const { select, selectNonce } = useLocalSearchParams<{ select?: string; selectNonce?: string }>();
  const requestedId = select ? Number(select) : null;
  useEffect(() => {
    if (!selectNonce) return;
    if (requestedId !== null && Number.isFinite(requestedId)) setSelectedId(requestedId);
    router.setParams({ select: undefined, selectNonce: undefined });
  }, [requestedId, selectNonce, router]);
  useEffect(() => {
    if (twoPane && !selectedVisible && firstItemId !== null && !selectNonce)
      setSelectedId(firstItemId);
  }, [twoPane, selectedVisible, firstItemId, selectNonce]);
  const listOptions = useMemo(
    () => ({
      ...fixedScrollHeaderOptions(t("tabSchedule")),
      unstable_headerLeftItems: () => [
        {
          type: "custom" as const,
          element: screenTitleElement(t("tabSchedule")),
          hidesSharedBackground: true,
        },
      ],
      unstable_headerRightItems: () =>
        withBarGaps([
          filterMenuBarItem({
            accessibilityLabel: scheduleFilter.accessibilityLabel,
            active: scheduleFilter.active,
            onSelect: scheduleFilter.onSelect,
            rows: scheduleFilter.items.map((row) => ({
              id: row.id,
              label: row.label,
              selected: row.selected,
            })),
          }),
        ]),
      headerSearchBarOptions: {
        placeholder: t("scheduleSearchPlaceholder"),
        autoCapitalize: "none" as const,
        hideWhenScrolling: true,
        allowToolbarIntegration: false,
        placement: "integratedButton" as const,
        ...searchBarTextHandlers(setSearchQuery),
      },
    }),
    [scheduleFilter, t],
  );
  const paneBarItems = useMemo<PaneBarItem[]>(
    () =>
      withBarGaps([
        {
          type: "button",
          label: bellLabel,
          accessibilityLabel: bellLabel,
          icon: { type: "sfSymbol", name: bellIcon },
          ...(unreadCount > 0
            ? {
                badge: {
                  value: unreadCount > 99 ? "99+" : String(unreadCount),
                  style: { backgroundColor: colors.destructiveFill, color: colors.onBadge },
                },
              }
            : {}),
          onPress: openAlerts,
        },
        ...(canManage
          ? [
              {
                type: "button" as const,
                label: t("scheduleAdd"),
                accessibilityLabel: t("scheduleAdd"),
                icon: { type: "sfSymbol" as const, name: "plus" as const },
                onPress: () => setFormTarget("create"),
              },
            ]
          : []),
      ]),
    [bellIcon, bellLabel, canManage, openAlerts, t, unreadCount],
  );
  const emptyDetailOptions = useMemo(
    () => ({
      // Same bar as the list pane's, so both titles and their items share one top line.
      headerBlurEffect: "none" as const,
      headerShadowVisible: false,
      headerTransparent: true,
      title: "",
      unstable_headerRightItems: () => paneBarItems,
    }),
    [paneBarItems],
  );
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
              <FilterMenu {...scheduleFilter} />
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
            zIndex: zIndex.control,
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
        {/* The visible route bar insets the nested stacks: cancel it so both panes keep one top line. */}
        <View style={{ flex: 1, flexDirection: "row" }}>
          <Animated.View
            style={[
              {
                flex: twoPane ? 0 : 1,
                paddingTop: glassAvailable && inlineMacSearch && !twoPane ? nativeHeaderHeight : 0,
              },
              twoPane ? listPaneStyle : null,
            ]}
          >
            {twoPane && !nativePane ? (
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
            <PaneNativeStack enabled={nativePane} rootOptions={listOptions}>
              {nativePane ? <PaneBarHeight onChange={setPaneBarHeight} /> : null}
              {/* UIKit's marker aborts the app when it has no scroll view below it (H4, H55). */}
              <ScrollEdges
                mode={!listReady ? null : nativePane ? "soft" : twoPane ? "hidden" : null}
              >
                <ScheduleScrollGestureBoundary
                  enabled={scheduleScrollGuardEnabled}
                  gesture={scheduleScrollGesture}
                >
                  {listReady ? (
                    <HeaderInsetSectionList
                      // A filtered list starts over: kept, its sticky date stays where the old content put it.
                      key={`${selectedKinds.join()}:${scannableOnly}:${listPrefs.sort}`}
                      ref={listRef}
                      style={{
                        opacity: loading || sections.length === 0 || initialPositioned ? 1 : 0,
                      }}
                      pointerEvents={
                        loading || sections.length === 0 || initialPositioned ? "auto" : "none"
                      }
                      sections={sections}
                      keyExtractor={(row) => (row.kind === "now" ? row.id : String(row.id))}
                      contentInsetAdjustmentBehavior={listInsetAdjustment}
                      topInset={insetListForNativeHeader ? listHeaderHeight : 0}
                      contentContainerStyle={{
                        // UIKit adds the bottom safe area only under automatic adjustment.
                        paddingBottom:
                          canManage && !glassAvailable
                            ? tabBarScrollBottomInset + FAB_BOTTOM_OFFSET + FAB_SIZE + 16
                            : listInsetAdjustment === "never"
                              ? // The pane ends at the display's rounded corner: its last card clears it.
                                tabBarBottomInset + (nativePane ? space.xl : 0)
                              : // Android ignores automatic adjustment, so nothing else clears the bar.
                                process.env.EXPO_OS === "android"
                                ? tabBarBottomInset + space.sm
                                : tabBarScrollBottomInset - space.lg,
                      }}
                      refreshControl={
                        <AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />
                      }
                      stickySectionHeadersEnabled
                      onScrollBeginDrag={() => {
                        userScrolled.current = true;
                      }}
                      onScrollToTop={() => {
                        userScrolled.current = true;
                      }}
                      onScrollToIndexFailed={(info) => retryScrollToActive(info)}
                      ListHeaderComponent={
                        <View style={{ gap: 8 }}>
                          <StaleDataBanner updatedAt={staleSince} />
                          {notifications.error ? (
                            <RequestFeedback
                              error={notifications.error}
                              message={t("scheduleReminderError")}
                              onRetry={notifications.retry}
                            />
                          ) : null}
                        </View>
                      }
                      ListHeaderComponentStyle={{
                        paddingHorizontal: listRowPadding,
                        paddingTop: 8,
                      }}
                      ListEmptyComponent={
                        loading ? (
                          <ScheduleSkeleton
                            paddingHorizontal={listRowPadding}
                            timeWidth={timeWidth}
                          />
                        ) : error ? (
                          <RequestFeedback error={error} onRetry={() => void load()} />
                        ) : items.length > 0 ? (
                          <NoResultsState
                            onClear={
                              selectedKinds.length > 0 || scannableOnly
                                ? () => updateListPrefs({ kinds: [], scannableOnly: false })
                                : undefined
                            }
                          />
                        ) : (
                          <EmptyState
                            icon="calendar.badge.clock"
                            art="schedule"
                            title={t("scheduleEmptyTitle")}
                          />
                        )
                      }
                      renderSectionHeader={({ section }) => {
                        const title = (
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
                        );
                        const headerStyle = {
                          minHeight: Math.max(
                            SECTION_HEADER_HEIGHT,
                            type.footnote.lineHeight * fontScale,
                          ),
                          justifyContent: "center",
                        } as const;
                        // Only the native soft scroll-edge blur sits behind a pinned date; the banded
                        // layouts (no native bar) keep their own solid band.
                        const blurBehind = glassAvailable && (nativePane || !twoPane);
                        const background = blurBehind ? colors.transparent : colors.background;
                        return twoPane && !nativePane ? (
                          <View style={{ ...headerStyle, backgroundColor: background }}>
                            {title}
                          </View>
                        ) : (
                          <ScrollEdgeContainer
                            title={section.title}
                            horizontalInset={listRowPadding}
                            style={{ ...headerStyle, backgroundColor: background }}
                          >
                            {title}
                          </ScrollEdgeContainer>
                        );
                      }}
                      renderItem={({ item, index, section }) =>
                        item.kind === "now" ? (
                          <View
                            style={{
                              alignItems: "center",
                              flexDirection: "row",
                              gap: compactTimeline ? space.xxs : space.sm,
                              paddingLeft: space.sm,
                              paddingRight: listRowPadding,
                              paddingBottom: space.sm,
                            }}
                          >
                            <Text
                              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                              numberOfLines={1}
                              style={[
                                type.footnote,
                                {
                                  color: colors.interactiveText,
                                  fontVariant: ["tabular-nums"],
                                  fontWeight: "700",
                                  textAlign: "right",
                                  width: timeWidth,
                                },
                              ]}
                            >
                              {formatTime(now, language)}
                            </Text>
                            <View
                              style={{
                                alignItems: "center",
                                width: compactTimeline ? COMPACT_TIMELINE_NODE : TIMELINE_NODE,
                              }}
                            >
                              <View
                                style={{
                                  backgroundColor: colors.accent,
                                  borderRadius: radius.full,
                                  height: space.row,
                                  width: space.row,
                                }}
                              />
                            </View>
                            <View style={{ backgroundColor: colors.accent, flex: 1, height: 2 }} />
                          </View>
                        ) : (
                          <ScheduleSwipeRow
                            interactive
                            enabled={canManage}
                            editLabel={t("scheduleEdit")}
                            deleteLabel={t("scheduleDelete")}
                            editCaption={t("edit")}
                            deleteCaption={t("delete")}
                            onEdit={() => setFormTarget(item)}
                            onDelete={() => confirmDelete(item)}
                            scrollGesture={
                              scheduleScrollGuardEnabled ? scheduleScrollGesture : undefined
                            }
                          >
                            <ScheduleRow
                              item={item}
                              compact={compactTimeline}
                              timeWidth={timeWidth}
                              now={now}
                              language={language}
                              first={index === 0}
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
                  ) : null}
                </ScheduleScrollGestureBoundary>
              </ScrollEdges>
            </PaneNativeStack>
          </Animated.View>
          {twoPane ? (
            <View
              onLayout={({ nativeEvent }) => setDetailPaneWidth(nativeEvent.layout.width)}
              style={{
                borderLeftColor: colors.separator,
                borderLeftWidth: StyleSheet.hairlineWidth,
                flex: 1,
                // The crease stays page colour; the hairline and the detail start after it.
                marginLeft: paneLayout.gutter,
              }}
            >
              <View style={{ flex: 1 }}>
                {selectedId !== null && selectedVisible ? (
                  <ScheduleDetailScreen
                    barItems={nativePane ? paneBarItems : undefined}
                    columnMaxWidth={DETAIL_MAX_WIDTH}
                    editSignal={editSignal}
                    embedded
                    id={String(selectedId)}
                    nativePane={nativePane}
                    onScrollOffset={setDetailOffset}
                    topInset={detailBand}
                  />
                ) : (
                  <PaneNativeStack enabled={nativePane} rootOptions={emptyDetailOptions}>
                    <PanePlaceholder
                      icon="calendar"
                      art="schedule"
                      title={t("presenceChooseActivity")}
                    />
                  </PaneNativeStack>
                )}
                {nativePane ? null : (
                  <>
                    <View
                      pointerEvents="none"
                      style={{
                        ...(StyleSheet.absoluteFill as object),
                        opacity: Math.min(1, Math.max(0, detailOffset / 16)),
                      }}
                    >
                      <TopEdgeBlur height={detailBand + space.lg} />
                    </View>
                    <View
                      pointerEvents="none"
                      style={{
                        height: detailBand,
                        left: 0,
                        maxWidth: DETAIL_MAX_WIDTH,
                        paddingLeft: DETAIL_TITLE_INSET,
                        paddingTop: SCREEN_TITLE_CENTER - SCREEN_TITLE.lineHeight / 2,
                        paddingRight: titleTrailingPadding,
                        position: "absolute",
                        right: 0,
                        top: 0,
                      }}
                    >
                      <Text
                        accessibilityRole="header"
                        numberOfLines={1}
                        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                        style={{ color: colors.label, ...SCREEN_TITLE }}
                      >
                        {selectedTitle ?? ""}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </ScheduleSelectionContext.Provider>
      {glassAvailable && !twoPane ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.View hidesSharedBackground>
            {screenTitleElement(t("tabSchedule"), { inPane: false })}
          </Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : null}
      {glassAvailable && !nativePane ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon={bellIcon}
            separateBackground
            accessibilityLabel={bellLabel}
            onPress={openAlerts}
          >
            {unreadCount > 0 ? (
              <Stack.Toolbar.Badge>
                {unreadCount > 99 ? "99+" : String(unreadCount)}
              </Stack.Toolbar.Badge>
            ) : null}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Spacer width={8} />
          {canManage ? (
            <Stack.Toolbar.Button
              icon="plus"
              variant="prominent"
              accessibilityLabel={t("scheduleAdd")}
              onPress={() => setFormTarget("create")}
            />
          ) : null}
          {canManage && twoPane && selectedVisible && barEdge === null ? (
            <Stack.Toolbar.Button
              icon="pencil"
              accessibilityLabel={t("scheduleEdit")}
              onPress={() => setEditSignal((count) => count + 1)}
            />
          ) : null}
          {canManage || (twoPane && selectedId !== null) ? (
            <Stack.Toolbar.Spacer width={8} />
          ) : null}
          {/* H59: the filter shares the search item's surface, and its menu stays open. */}
          <Stack.Toolbar.View>
            <FilterMenu {...scheduleFilter} embedded />
          </Stack.Toolbar.View>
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
          onDeleted={finishFormDelete}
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
  onDeleted,
}: {
  target: "create" | ScheduleItem | null;
  onClose: () => void;
  onSubmit: (
    values: ScheduleInput,
    pendingOwners: ({ userId: number } | { freeTextName: string })[],
  ) => Promise<AdminScheduleItem>;
  onSaved: (item: AdminScheduleItem) => void | Promise<void>;
  onDeleted: (id: number) => void;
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
            onRetry={() => {
              setError(null);
              setAttempt((current) => current + 1);
            }}
          />
        )
      }
      onDeleted={onDeleted}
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

/** Provided on expanded windows only: opening an item fills the detail pane. */
const ScheduleSelectionContext = createContext<{
  selectedId: number | null;
  select: (id: number) => void;
  paneWidth: number;
} | null>(null);

/** Keeps localized 12-hour labels and their meridiem on one line. */
const TIME_WIDTH = 62;

function ScheduleSkeleton({
  paddingHorizontal,
  timeWidth,
}: {
  paddingHorizontal: number;
  timeWidth: number;
}) {
  return (
    <SkeletonGroup testID="schedule-skeleton">
      {(["72%", "54%", "64%", "48%", "68%", "58%"] as const).map((width, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
          key={index}
          style={{ flexDirection: "row", gap: 12, paddingHorizontal }}
        >
          <SkeletonBar width={timeWidth - 12} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBar width={width} />
            <SkeletonBar width="38%" height={13} />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}
const BELL_SIZE = 44;
const ROW_CHROME_WIDTH = TIME_WIDTH + TIMELINE_NODE + 2 * space.sm + 2 * space.md + BELL_SIZE;

/** Narrow list panes tighten the row's outer padding so the title keeps its room. */
function scheduleRowPadding(paneWidth: number): number {
  return paneWidth < 400 ? 12 : 16;
}

function ScheduleRow({
  item,
  compact,
  timeWidth,
  now,
  language,
  first,
  last,
  reminderOn,
  reminderBusy,
  onToggleReminder,
}: {
  item: ScheduleItem;
  compact: boolean;
  timeWidth: number;
  now: number;
  language: string;
  first: boolean;
  last: boolean;
  reminderOn: boolean | null;
  reminderBusy: boolean;
  onToggleReminder: () => void;
}) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const rowActions = useSwipeRowActions();
  const selection = useContext(ScheduleSelectionContext);
  const beginNavigation = useNavigationOnce();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const paneWidth = selection?.paneWidth ?? Math.min(windowWidth, maxContentWidth(windowWidth));
  const rowPadding = scheduleRowPadding(paneWidth);
  const accessibilityText = isAccessibilityTextSize(fontScale);
  const badgeInline = badgeFitsBesideTitle(
    paneWidth -
      rowPadding -
      space.sm -
      ROW_CHROME_WIDTH +
      TIME_WIDTH -
      timeWidth +
      (compact
        ? TIMELINE_NODE - COMPACT_TIMELINE_NODE + 2 * (space.sm - space.xxs) + space.lg - space.md
        : 0),
    accessibilityText,
  );
  useEventTimeZone();
  const clock = { hour: "2-digit", minute: "2-digit" } as const;
  const time = formatEventTime(item.startsAt, language, clock);
  const end = formatEventTime(item.endsAt, language, clock);
  const startsAt = safeTimestamp(item.startsAt);
  const endsAt = safeTimestamp(item.endsAt);
  const past = endsAt < now;
  const progress =
    startsAt <= now && now <= endsAt && endsAt > startsAt
      ? (now - startsAt) / (endsAt - startsAt)
      : null;
  const selected = selection?.selectedId === item.id;
  const typeLabel = scheduleTypeMeta(item.type, t);
  const hosts = (item.enterprises ?? []).map((company) => company.name).join(", ");
  const meta = [typeLabel, item.location].filter(Boolean).join(", ");
  const reminderLabel =
    reminderOn === null
      ? null
      : t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", { name: item.title });
  const scannable = Boolean(
    canScanActivities(me?.capabilities ?? []) && item.requiresScan && item.activityId,
  );
  const badge =
    item.visibility === "hidden" ? (
      <StatusPill tone="warning">{t("scheduleDraftBadge")}</StatusPill>
    ) : null;

  const actions =
    reminderOn !== null || scannable ? (
      <View
        style={{
          alignItems: accessibilityText ? "center" : "flex-end",
          flexDirection: accessibilityText ? "row-reverse" : "column",
          gap: space.sm,
        }}
      >
        {reminderOn !== null ? (
          <PressableFeedback
            feedback="opacity"
            accessibilityLabel={reminderLabel ?? undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: reminderOn, busy: reminderBusy }}
            onPress={(event: GestureResponderEvent) => {
              event.stopPropagation();
              onToggleReminder();
            }}
            hitSlop={space.sm}
            style={{
              alignItems: "flex-end",
              height: BELL_SIZE - space.md,
              justifyContent: accessibilityText ? "center" : undefined,
              width: BELL_SIZE - space.md,
            }}
          >
            <SymbolView
              name={reminderOn ? "bell.fill" : "bell"}
              tintColor={reminderOn ? colors.accent : colors.tertiaryLabel}
              size={19}
            />
          </PressableFeedback>
        ) : null}
        {scannable ? (
          <SymbolView
            name="wave.3.right"
            tintColor={colors.tertiaryLabel}
            size={19}
            accessible={false}
          />
        ) : null}
      </View>
    ) : null;
  const timeColor =
    progress !== null ? colors.interactiveText : past ? colors.secondaryLabel : colors.label;

  const card = (
    <View
      style={{
        backgroundColor: selected ? colors.accentSurface : colors.surface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexDirection: accessibilityText ? "column" : "row",
        gap: space.sm,
        minHeight: SWIPE_ROW_MIN_HEIGHT,
        padding: space.md,
        paddingLeft: compact ? space.md : space.lg,
      }}
    >
      {accessibilityText ? (
        <View
          style={{ alignItems: "center", flexDirection: "row", justifyContent: "space-between" }}
        >
          <TimelineNode type={item.type} live={progress !== null} past={past} />
          {actions}
        </View>
      ) : null}
      <View style={{ flex: accessibilityText ? undefined : 1, flexShrink: 1, gap: space.xxs }}>
        {accessibilityText ? (
          <View style={{ columnGap: space.xs, flexDirection: "row", flexWrap: "wrap" }}>
            <Text
              style={[
                type.footnote,
                { color: timeColor, fontVariant: ["tabular-nums"], fontWeight: "600" },
              ]}
            >
              {time}
            </Text>
            <Text
              style={[
                type.footnote,
                { color: colors.secondaryLabel, fontVariant: ["tabular-nums"] },
              ]}
            >
              {`– ${end}`}
            </Text>
          </View>
        ) : null}
        <View
          style={{
            alignItems: "flex-start",
            flexDirection: badgeInline ? "row" : "column",
            gap: space.sm,
          }}
        >
          <Text
            dynamicTypeRamp="headline"
            numberOfLines={accessibilityText ? undefined : 2}
            style={[
              type.headline,
              {
                color: past ? colors.secondaryLabel : colors.label,
                flex: badgeInline ? 1 : undefined,
                flexShrink: 1,
              },
            ]}
          >
            {item.title}
          </Text>
          {badge}
        </View>
        {meta ? (
          <Text
            numberOfLines={accessibilityText ? undefined : 2}
            style={[type.subhead, { color: colors.secondaryLabel }]}
          >
            {meta}
          </Text>
        ) : null}
        {hosts ? (
          <Text
            numberOfLines={accessibilityText ? undefined : 1}
            style={[type.footnote, { color: colors.secondaryLabel }]}
          >
            {hosts}
          </Text>
        ) : null}
      </View>
      {accessibilityText ? null : actions}
    </View>
  );

  const press = {
    accessibilityLabel: [
      item.title,
      time,
      end,
      item.location,
      reminderLabel,
      scannable ? t("scheduleFilterScannable") : null,
    ]
      .filter(Boolean)
      .join(", "),
    accessibilityRole: "button" as const,
    accessibilityState: { selected },
    ...rowActions,
    style: { flex: 1, paddingBottom: space.sm },
  };

  return (
    <View
      style={{
        flexDirection: "row",
        gap: compact ? space.xxs : space.sm,
        paddingLeft: space.sm,
        paddingRight: rowPadding,
      }}
    >
      {accessibilityText ? null : (
        <>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ alignItems: "flex-end", paddingTop: TIMELINE_NODE_TOP, width: timeWidth }}
          >
            <Text
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              numberOfLines={1}
              style={[
                type.footnote,
                {
                  color: timeColor,
                  fontVariant: ["tabular-nums"],
                  fontWeight: "600",
                },
              ]}
            >
              {time}
            </Text>
            <Text
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              numberOfLines={1}
              style={[
                type.caption,
                { color: colors.secondaryLabel, fontVariant: ["tabular-nums"] },
              ]}
            >
              {end}
            </Text>
          </View>
          <TimelineRail
            type={item.type}
            first={first}
            last={last}
            past={past}
            progress={progress}
            compact={compact}
          />
        </>
      )}
      {selection ? (
        <PressableFeedback {...press} feedback="scale" onPress={() => selection.select(item.id)}>
          {card}
        </PressableFeedback>
      ) : (
        <Link
          asChild
          href={{
            pathname: "/schedule/[id]",
            params: { id: String(item.id), title: item.title },
          }}
          onPress={(event) => {
            if (!beginNavigation()) event.preventDefault();
          }}
        >
          <PressableFeedback {...press} feedback="opacity">
            <Link.AppleZoom>
              <View collapsable={false}>{card}</View>
            </Link.AppleZoom>
          </PressableFeedback>
        </Link>
      )}
    </View>
  );
}
