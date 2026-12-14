import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  usePathname,
  useRouter,
} from "expo-router";
import Stack from "expo-router/stack";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlatList, Text, useWindowDimensions, View } from "react-native";
import { Touchable } from "react-native-gesture-handler";
import Animated, {
  useAnimatedScrollHandler,
  useDerivedValue,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { FilterMenu } from "@/components/filter-menu";
import {
  nameReveal,
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
} from "@/components/floating-title";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EntryBackToolbar } from "@/components/header-back-button";
import { GroupHeader } from "@/components/help-desk/rows";
import {
  EmptyState,
  LegacyBackButton,
  LegacyScreenHeader,
  Separator,
} from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { OfflineNotice } from "@/components/status-notice";
import { SymbolView } from "@/components/symbol";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { prefetchImageTint } from "@/lib/image-tint";
import { emitManualActivityScan } from "@/lib/manual-activity-scan";
import { safeBack, transparentDetailHeaderOptions } from "@/lib/navigation";
import { filterMenuBarItem, withBarGaps } from "@/lib/pane-header-items";
import { type PeopleSort, usePeopleListPrefs } from "@/lib/people-list-prefs";
import { seedPeople } from "@/lib/profile-seed";
import {
  ROLE_FILTER_ALL_ICON,
  roleDisplayName,
  roleFilterOptionsFromRoster,
} from "@/lib/role-filters";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { collapseProgress } from "@/lib/scan-pane";
import { listScannerPeople } from "@/lib/scanner-db";
import type { ScannerPerson } from "@/lib/scanner-types";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useNavigationOnce } from "@/lib/use-navigation-once";
import { isSyncConflict, useScannerSync } from "@/lib/use-scanner";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { useOperatorListColumn } from "@/theme/layout-screens";

const SORT_FIELDS = [
  ["name", "peopleSortName", "textformat"],
  ["email", "peopleSortEmail", "envelope"],
] as const satisfies readonly (readonly [string, MessageKey, string])[];
const SORT_DIRECTIONS = [
  ["asc", "peopleSortAsc", "arrow.up"],
  ["desc", "peopleSortDesc", "arrow.down"],
] as const satisfies readonly (readonly [string, MessageKey, string])[];

type DirectoryRow = ScannerPerson | { header: string; count: number };

const REVEAL_LEAD = 40;
const VIEWABILITY = { itemVisiblePercentThreshold: 50 };

const isHeaderRow = (row: DirectoryRow | undefined): boolean => !!row && "header" in row;

/**
 * The people finder. As a route it owns its native header. `embedded` (inside
 * `PeopleFinderPane`, over a two-pane scanner) draws the same filter menu and search as the
 * legacy header in ONE row, led by a back item named `backLabel` that calls `onClose`, and a pick
 * goes to `onSelect` instead of navigating. `requireBadge` lists only people who hold a badge
 * (an activity scan can only use a badge).
 */
export function PeopleDirectoryScreen({
  backLabel,
  embedded = false,
  headerTopInset = 0,
  nativeHeader = false,
  onClose,
  onSelect,
  requireBadge = false,
}: {
  backLabel?: string;
  embedded?: boolean;
  /** Space above the embedded header row. */
  headerTopInset?: number;
  /** Inside a native stack (`pane-people-stack.ios.tsx`): the stack's bar is the header. */
  nativeHeader?: boolean;
  onClose?: () => void;
  onSelect?: (person: ScannerPerson) => void;
  requireBadge?: boolean;
} = {}) {
  const listColumn = useOperatorListColumn();
  const { activityId } = useLocalSearchParams<{ activityId?: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const navigation = useNavigation();
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const sync = useScannerSync();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const {
    prefs: { sort, groupByRole, roles: selectedRoles, eventAccessOnly },
    update: updatePrefs,
  } = usePeopleListPrefs();
  const [people, setPeople] = useState<ScannerPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [topIndex, setTopIndex] = useState(0);
  const titleProgress = useSharedValue(0);
  const titleLayout = useRef({ height: 0, y: 0 });
  const barCentreY = useBarCentreY();
  const nameFade = useLargeTitleFade(titleProgress);
  const glassAvailable = isRealLiquidGlassAvailable();
  const androidTopInset = useAndroidTopInset();
  const legacyTopInset = process.env.EXPO_OS === "ios" ? insets.top : androidTopInset;
  // The panel keeps the standalone iPad large title: it scrolls away while the header's inline
  // title fades in.
  // Exactly one title: in the pane's native stack the bar's large title (collapsing into the
  // inline one) is the only provider, so no list-header title is drawn there.
  const showInlineListTitle = !nativeHeader && (embedded || glassAvailable);
  const nativeEdge = hasNativeScrollEdge();
  const ownHeader = !nativeHeader && (embedded || !glassAvailable);
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const listRef = useRef<FlatList<DirectoryRow>>(null);
  const scrollY = useSharedValue(0);
  const titleFade = useDerivedValue(() => collapseProgress(scrollY.get()));
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });

  // SQLite is an offline backup. Once an online sync has a response, prefer
  // that snapshot even if the local roster could not be opened or written.
  const directory = sync.serverSnapshot?.people ?? people;

  const trueTop = useTrueTopScroll(listRef);

  const roleFilters = useMemo(() => {
    const options = roleFilterOptionsFromRoster(directory, (role) => roleDisplayName(role, t));
    return [{ value: "all" as const, label: t("roleAll"), icon: ROLE_FILTER_ALL_ICON }, ...options];
  }, [directory, t]);

  const selectFilter = useCallback(
    (id: string) => {
      if (id.startsWith("sort:")) return updatePrefs({ sort: id.slice(5) as PeopleSort });
      if (id === "eventAccess") return updatePrefs({ eventAccessOnly: !eventAccessOnly });
      if (id === "group:none" || id === "group:role") {
        return updatePrefs({ groupByRole: id === "group:role" });
      }
      if (id === "all") return updatePrefs({ roles: [], eventAccessOnly: false });
      const role = id.slice("role:".length);
      updatePrefs({
        roles: selectedRoles.includes(role)
          ? selectedRoles.filter((value) => value !== role)
          : [...selectedRoles, role],
      });
    },
    [eventAccessOnly, selectedRoles, updatePrefs],
  );
  const filterItems = useMemo(
    () => [
      {
        id: "group:none",
        label: t("peopleGroupNone"),
        icon: "list.bullet" as const,
        section: t("helpGroup"),
        choice: true,
        selected: !groupByRole,
      },
      {
        id: "group:role",
        label: t("peopleGroupRole"),
        icon: "person.2" as const,
        section: t("helpGroup"),
        choice: true,
        selected: groupByRole,
      },
      ...SORT_FIELDS.flatMap(([field, fieldKey, fieldIcon]) =>
        SORT_DIRECTIONS.map(([direction, directionKey, icon]) => ({
          id: `sort:${field}:${direction}`,
          label: t(directionKey),
          icon,
          section: t("helpSort"),
          submenu: t(fieldKey),
          submenuIcon: sort.startsWith(field)
            ? SORT_DIRECTIONS.find(([value]) => sort.endsWith(value))?.[2]
            : fieldIcon,
          closes: true,
          selected: sort === `${field}:${direction}`,
        })),
      ),
      ...roleFilters.flatMap((filter) =>
        filter.value === "all"
          ? [
              {
                id: "all",
                label: filter.label,
                icon: filter.icon,
                section: t("scheduleFilter"),
                selected: selectedRoles.length === 0 && !eventAccessOnly,
              },
              {
                id: "eventAccess",
                label: t("peopleFilterEventAccess"),
                icon: "checkmark.seal" as const,
                section: t("scheduleFilter"),
                selected: eventAccessOnly,
              },
            ]
          : [
              {
                id: `role:${filter.value}`,
                label: filter.label,
                icon: filter.icon,
                section: t("scheduleFilter"),
                submenu: t("peopleFilterRole"),
                submenuIcon: "person.2" as const,
                marksSelection: true,
                selected: selectedRoles.includes(filter.value),
              },
            ],
      ),
    ],
    [eventAccessOnly, groupByRole, roleFilters, selectedRoles, sort, t],
  );
  const filterMenu = useMemo(
    () => (
      <FilterMenu
        accessibilityLabel={t("scannerFilterGroups")}
        active={selectedRoles.length > 0 || eventAccessOnly || sort !== "name:asc" || groupByRole}
        items={filterItems}
        onSelect={selectFilter}
      />
    ),
    [eventAccessOnly, filterItems, groupByRole, selectFilter, selectedRoles.length, sort, t],
  );

  // The same filter as a real bar item, for the pane's native stack.
  const filterBarItem = useMemo(
    () =>
      filterMenuBarItem({
        accessibilityLabel: t("scannerFilterGroups"),
        active: selectedRoles.length > 0 || eventAccessOnly || sort !== "name:asc" || groupByRole,
        onSelect: selectFilter,
        rows: filterItems,
      }),
    [eventAccessOnly, filterItems, groupByRole, selectFilter, selectedRoles.length, sort, t],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPeople(await listScannerPeople());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (sync.lastSync) void load();
  }, [load, sync.lastSync]);
  // Badge assignments/removals happen on the person detail screen, a
  // separate mounted instance with its own sync state — reload from SQLite
  // whenever this list regains focus so a just-applied change isn't stuck
  // showing stale data until this screen's own 15s sync tick catches up.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Deliberately not folding `sync.error` into this screen's own load error:
  // that reflects the background scan-queue sync (retried every 15s / on
  // app resume), whose transient failures shouldn't flash an error over an
  // already-loaded list. It gets its own banner below, and only appears
  // once auto-retry has actually given up (a single blip self-heals quietly
  // on the next tick) — see useScannerSync's autoRetryPaused.
  const loadError = sync.serverSnapshot ? null : error;
  const syncError = sync.autoRetryPaused ? sync.error : null;

  async function onRefresh() {
    setRefreshing(true);
    try {
      await sync.sync();
      // The online snapshot is the source of truth and updates the list
      // directly. Local reload is best-effort and is already attempted by the
      // sync hook; do not keep pull-to-refresh spinning on a broken cache.
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error());
    } finally {
      setRefreshing(false);
    }
  }

  useLayoutEffect(() => {
    if (nativeHeader) {
      // The pane's own native stack: the standalone People configuration, with the filter as the
      // trailing bar item and the back item named after the pane it covers.
      navigation.setOptions({
        headerBackTitle: backLabel,
        headerLargeTitle: true,
        // Its own bar item: iOS 26 would otherwise merge it with the search into one capsule.
        unstable_headerRightItems: () => withBarGaps([filterBarItem]),
        headerSearchBarOptions: {
          placeholder: t("scannerPeopleSearchPlaceholder"),
          autoCapitalize: "none",
          hideWhenScrolling: true,
          allowToolbarIntegration: false,
          placement: "integratedButton",
          ...searchBarTextHandlers(setQuery),
        },
        headerShadowVisible: false,
        headerTransparent: true,
        title: t("scannerPeople"),
      });
      return;
    }
    // Embedded, the host screen owns the header options.
    if (embedded) return;
    if (!glassAvailable) {
      navigation.setOptions({ headerShown: false });
      return;
    }
    // The title and its role subtitle are drawn over the transparent bar (`ScrollBarTitle`), as on
    // the challenge page, so the native large title stays off.
    navigation.setOptions({
      ...transparentDetailHeaderOptions,
      headerSearchBarOptions: {
        placeholder: t("scannerPeopleSearchPlaceholder"),
        autoCapitalize: "none",
        hideWhenScrolling: false,
        allowToolbarIntegration: false,
        // iOS 26 otherwise expands this into a full field on regular-width
        // iPads whenever UIKit decides there is enough trailing space.
        placement: "integratedButton",
        ...searchBarTextHandlers(setQuery),
      },
      headerRight: undefined,
    });
  }, [backLabel, embedded, filterBarItem, glassAvailable, nativeHeader, navigation, t]);

  const filtered = useMemo(() => {
    const needle = query.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    return directory.filter((person) => {
      // An activity scan can only ever be logged against a badge, so this
      // list (unlike the plain scan directory, which lists everyone) only
      // shows people who already have one.
      if ((activityId || requireBadge) && !person.badgeId) return false;
      if (eventAccessOnly && !person.eventAccess) return false;
      if (
        selectedRoles.length > 0 &&
        (person.role === null || !selectedRoles.includes(person.role))
      )
        return false;
      if (!needle) return true;
      return [
        person.name,
        person.surname,
        person.email,
        person.badgeId,
        person.dni,
        roleDisplayName(person.role, t),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [directory, eventAccessOnly, query, selectedRoles, activityId, requireBadge, t]);

  const rows = useMemo<DirectoryRow[]>(() => {
    const key = (person: ScannerPerson) =>
      sort.startsWith("email")
        ? person.email
        : [person.name, person.surname].filter(Boolean).join(" ") || person.email;
    const direction = sort.endsWith("desc") ? -1 : 1;
    const byKey = [...filtered].sort((a, b) => direction * key(a).localeCompare(key(b)));
    if (!groupByRole) return byKey;
    const roles = [...new Set(byKey.map((person) => roleDisplayName(person.role, t)))].sort(
      (a, b) => a.localeCompare(b),
    );
    const members = (role: string) =>
      byKey.filter((person) => roleDisplayName(person.role, t) === role);
    return roles.flatMap((role) => [
      { header: role, count: members(role).length },
      ...members(role),
    ]);
  }, [filtered, groupByRole, sort, t]);

  const groupSubtitle = useMemo(() => {
    if (!groupByRole) return undefined;
    for (let index = Math.min(topIndex, rows.length - 1); index >= 0; index--) {
      const row = rows[index];
      if (row && isHeaderRow(row)) {
        return `${(row as { header: string }).header} / ${(row as { count: number }).count}`;
      }
    }
    return undefined;
  }, [groupByRole, rows, topIndex]);
  const onViewable = useRef(({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
    setTopIndex(viewableItems[0]?.index ?? 0);
  }).current;

  const beginNavigation = useNavigationOnce();
  const openPerson = useCallback(
    (person: ScannerPerson) => {
      if (!embedded && !beginNavigation()) return;
      if (activityId) {
        // Guaranteed by the `filtered` list above.
        emitManualActivityScan(Number(activityId), person.badgeId!);
        safeBack(router, {
          pathname: "/activities/[id]",
          params: { id: activityId },
        });
        return;
      }
      if (embedded && onSelect) {
        onSelect(person);
        return;
      }
      prefetchImageTint(person.photoUrl);
      seedPeople([
        {
          userId: person.userId,
          displayName: [person.name, person.surname].filter(Boolean).join(" ") || person.email,
          photoUrl: person.photoUrl ?? null,
          email: person.email || null,
        },
      ]);
      router.push({
        pathname: pathname.includes("/others/")
          ? "/others/person/[id]"
          : pathname.includes("/activities/")
            ? "/activities/person/[id]"
            : "/scan/person/[id]",
        params: { id: String(person.userId) },
      });
    },
    [activityId, beginNavigation, embedded, onSelect, pathname, router],
  );

  const renderPersonRow = useCallback(
    ({ item }: { item: DirectoryRow }) =>
      "header" in item ? (
        <View style={{ paddingHorizontal: listColumn.paddingHorizontal, paddingTop: space.md }}>
          <GroupHeader title={item.header} count={item.count} />
        </View>
      ) : (
        <PersonRow gutter={listColumn.paddingHorizontal} person={item} onPress={openPerson} />
      ),
    [listColumn.paddingHorizontal, openPerson],
  );

  const legacyHeader = ownHeader ? (
    <LegacyScreenHeader
      actions={filterMenu}
      cancelLabel={t("cancel")}
      leading={
        embedded ? (
          <View style={{ alignItems: "center", height: 48, justifyContent: "center", width: 48 }}>
            <LegacyBackButton onPress={() => onClose?.()} />
          </View>
        ) : (
          <LegacyBackButton
            onPress={() =>
              safeBack(
                router,
                pathname.includes("/others/")
                  ? "/(tabs)/others/account"
                  : pathname.includes("/activities/")
                    ? "/(tabs)/schedule"
                    : "/(tabs)/scan",
              )
            }
          />
        )
      }
      onCloseSearch={() => {
        setSearchOpen(false);
        setQuery("");
      }}
      onOpenSearch={() => setSearchOpen(true)}
      onSearchQueryChange={setQuery}
      searchLabel={t("scheduleSearch")}
      searchOpen={searchOpen}
      searchPlaceholder={t("scannerPeopleSearchPlaceholder")}
      searchQuery={query}
      inlineTitle={embedded}
      titleFade={embedded ? titleFade : undefined}
      title={t("scannerPeople")}
      topInset={embedded ? headerTopInset : legacyTopInset}
    />
  ) : null;

  // Embedded, the list reports its scroll to the UI thread to collapse the large title.
  const ListComponent = (
    embedded && !nativeHeader ? Animated.FlatList : FlatList
  ) as typeof FlatList;
  const list = (
    <ListComponent
      ref={listRef}
      {...trueTop.scrollProps}
      contentInsetAdjustmentBehavior={embedded && !nativeHeader ? "never" : "automatic"}
      style={{ backgroundColor: colors.background, flex: 1 }}
      {...(!embedded && !nativeHeader && glassAvailable
        ? {
            onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
              setScrolled(event.nativeEvent.contentOffset.y > 8);
              // Offset 0 is the top of the list below the bar, so the name sits `y - offset` from there.
              const { height, y } = titleLayout.current;
              titleProgress.set(
                nameReveal(
                  y + height / 2 - event.nativeEvent.contentOffset.y,
                  height,
                  barCentreY + REVEAL_LEAD,
                ),
              );
            },
            onViewableItemsChanged: onViewable,
            scrollEventThrottle: 16,
            viewabilityConfig: VIEWABILITY,
          }
        : null)}
      {...(embedded && !nativeHeader
        ? {
            keyboardDismissMode: "on-drag" as const,
            keyboardShouldPersistTaps: "handled" as const,
            onScroll: scrollHandler,
            scrollEventThrottle: 16,
          }
        : null)}
      contentContainerStyle={{
        ...listColumn,
        paddingHorizontal: 0,
        flexGrow: 1,
        paddingBottom: Math.max(32, tabBarBottomInset + 16),
      }}
      data={rows}
      keyExtractor={(row) => ("header" in row ? `role:${row.header}` : String(row.userId))}
      ItemSeparatorComponent={({ leadingItem, trailingItem }) =>
        isHeaderRow(leadingItem) || isHeaderRow(trailingItem) ? null : (
          <Separator inset={listColumn.paddingHorizontal + 52} />
        )
      }
      initialNumToRender={12}
      maxToRenderPerBatch={8}
      windowSize={7}
      // A clipped header cannot be measured, so the bar title would never take over from it.
      removeClippedSubviews={embedded || nativeHeader || !glassAvailable}
      refreshControl={
        <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
      }
      ListHeaderComponent={
        showInlineListTitle || (loadError && directory.length > 0) || syncError ? (
          <View style={{ gap: 16, paddingBottom: showInlineListTitle ? 16 : 0, paddingTop: 8 }}>
            {showInlineListTitle ? (
              <Animated.Text
                accessibilityRole="header"
                onLayout={({ nativeEvent }) => {
                  titleLayout.current = {
                    height: nativeEvent.layout.height,
                    y: nativeEvent.layout.y + 8,
                  };
                }}
                style={[
                  {
                    color: colors.label,
                    fontSize: type.largeTitle.fontSize,
                    fontWeight: "700",
                    paddingHorizontal: listColumn.paddingHorizontal,
                  },
                  nameFade,
                ]}
              >
                {t("scannerPeople")}
              </Animated.Text>
            ) : null}
            {loadError && directory.length > 0 ? (
              <RequestFeedback
                error={loadError}
                message={t("requestError")}
                onRetry={() => void onRefresh()}
              />
            ) : null}
            {syncError && isSyncConflict(syncError) ? (
              <RequestFeedback
                error={new Error(syncError.message)}
                message={t("scannerSyncRejected")}
                onRetry={() => void sync.sync()}
              />
            ) : null}
            {syncError && !isSyncConflict(syncError) ? (
              <OfflineNotice onReconnect={async () => Boolean(await sync.sync())} />
            ) : null}
          </View>
        ) : null
      }
      ListEmptyComponent={
        loading || (directory.length === 0 && sync.syncing) ? (
          <RequestFeedback loading />
        ) : (loadError || (syncError && isSyncConflict(syncError))) && directory.length === 0 ? (
          <RequestFeedback
            error={loadError ?? new Error(syncError?.message)}
            message={t("requestError")}
            onRetry={() => void onRefresh()}
          />
        ) : (
          <EmptyState
            icon="person.2"
            title={query ? t("scannerNoResults") : t("scannerNoSyncedUsers")}
            description={query ? t("scannerTryAnotherSearch") : t("scannerRefreshDirectory")}
          />
        )
      }
      renderItem={renderPersonRow}
    />
  );

  // In the pane's native stack the list is the screen's own root scroll view (no wrapping View),
  // so UIKit collapses the large title and draws the scroll-edge blur as it scrolls.
  if (nativeHeader) return list;
  if (glassAvailable && !embedded)
    return (
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <ScrollEdge enabled={nativeEdge} active={scrolled}>
          {list}
        </ScrollEdge>
        <EntryBackToolbar fallback="/(tabs)/others/account" />
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.View hidesSharedBackground>{filterMenu}</Stack.Toolbar.View>
        </Stack.Toolbar>
        {scrolled ? (
          <ScrollBarTitle
            end={listColumn.paddingHorizontal + 96}
            nativeEdge={nativeEdge}
            progress={titleProgress}
            subtitle={groupSubtitle}
            title={t("scannerPeople")}
            backdrop={null}
          />
        ) : null}
      </View>
    );
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      {legacyHeader}
      {list}
    </View>
  );
}

const PersonRow = memo(function PersonRow({
  gutter,
  person,
  onPress,
}: {
  gutter: number;
  person: ScannerPerson;
  onPress: (person: ScannerPerson) => void;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  const fullName = [person.name, person.surname].filter(Boolean).join(" ");
  const displayName = fullName || person.email;
  // Only shown as its own line when it isn't already standing in for the
  // name above (someone with no name on file at all).
  const showEmailLine = Boolean(fullName) && Boolean(person.email);
  const participantWarning = !person.eventAccess
    ? { label: t("scannerNoEventAccess"), tone: "destructive" as const }
    : null;

  const nativeHighlight = process.env.EXPO_OS === "ios";
  const Row = nativeHighlight ? Touchable : PressableFeedback;
  return (
    <Row
      {...(nativeHighlight
        ? {
            activeUnderlayOpacity: 0.09,
            animationDuration: { in: 0, out: 60 },
            underlayColor: colors.label,
          }
        : { feedback: "row" as const })}
      accessible
      accessibilityHint={t("scannerViewPerson")}
      accessibilityLabel={[
        displayName,
        showEmailLine ? person.email : null,
        roleDisplayName(person.role, t),
        person.badgeId ?? t("scannerNoBadge"),
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityRole="button"
      onPress={() => onPress(person)}
      style={{
        alignItems: "center",
        backgroundColor: colors.background,
        flexDirection: "row",
        gap: 12,
        minHeight: participantWarning ? 98 : 84,
        paddingHorizontal: gutter,
        paddingVertical: 9,
      }}
    >
      <PersonAvatar
        userId={person.userId}
        size={40}
        name={displayName}
        uri={person.photoUrl ?? null}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          numberOfLines={accessibilityText ? undefined : 1}
          style={{ color: colors.label, fontSize: type.body.fontSize, fontWeight: "600" }}
        >
          {displayName}
        </Text>
        {showEmailLine ? (
          <Text
            numberOfLines={1}
            style={{
              color: colors.secondaryLabel,
              fontSize: type.footnote.fontSize,
              fontWeight: "400",
            }}
          >
            {person.email}
          </Text>
        ) : null}
        <Text
          numberOfLines={1}
          style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
        >
          {roleDisplayName(person.role, t)} · {person.badgeId ?? t("scannerNoBadge")}
        </Text>
        {participantWarning ? (
          <View style={{ alignItems: "center", flexDirection: "row", gap: 5 }}>
            <SymbolView
              name="exclamationmark.circle.fill"
              tintColor={colors.destructive}
              size={13}
              accessible={false}
            />
            <Text
              numberOfLines={accessibilityText ? undefined : 1}
              style={{
                color: colors.destructive,
                fontSize: type.footnote.fontSize,
                fontWeight: "600",
              }}
            >
              {participantWarning.label}
            </Text>
          </View>
        ) : null}
      </View>
      <SymbolView name="chevron.right" tintColor={colors.tertiaryLabel} size={14} />
    </Row>
  );
});
