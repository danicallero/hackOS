import { useFocusEffect, useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { Touchable } from "react-native-gesture-handler";
import { GroupHeader } from "@/components/help-desk/rows";
import { EmptyState, Separator } from "@/components/native-ui";
import { safeBack } from "@/components/navigation";
import { NoResultsState } from "@/components/no-results-state";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { OfflineNotice } from "@/components/status-notice";
import { SymbolView } from "@/components/symbol";
import { TitledPage } from "@/components/titled-page";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { prefetchImageTint } from "@/lib/image-tint";
import { emitManualActivityScan } from "@/lib/manual-activity-scan";
import { filterMenuBarItem } from "@/lib/pane-header-items";
import { type PeopleSort, usePeopleListPrefs } from "@/lib/people-list-prefs";
import { seedPeople } from "@/lib/profile-seed";
import {
  ROLE_FILTER_ALL_ICON,
  roleDisplayName,
  roleFilterOptionsFromRoster,
} from "@/lib/role-filters";
import { listScannerPeople } from "@/lib/scanner-db";
import type { ScannerPerson } from "@/lib/scanner-types";
import { useFirstRowBelowBar } from "@/lib/use-first-row-below-bar";
import { useNavigationOnce } from "@/lib/use-navigation-once";
import { isSyncConflict, retriableSyncFailure, useScannerSync } from "@/lib/use-scanner";
import { colors, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import type { ListPane } from "@/theme/layout-participant";

const SORT_FIELDS = [
  ["name", "peopleSortName", "textformat"],
  ["email", "peopleSortEmail", "envelope"],
] as const satisfies readonly (readonly [string, MessageKey, string])[];
const SORT_DIRECTIONS = [
  ["asc", "peopleSortAsc", "arrow.up"],
  ["desc", "peopleSortDesc", "arrow.down"],
] as const satisfies readonly (readonly [string, MessageKey, string])[];

type DirectoryRow = ScannerPerson | { header: string; count: number };

const isHeaderRow = (row: DirectoryRow | undefined): boolean => !!row && "header" in row;

/** An activity scan sets `requireBadge`. */
export function PeopleDirectoryScreen({
  pane,
  onClose,
  onSelect,
  requireBadge = false,
}: {
  /** Beside what it opens: a pick goes to `onSelect` instead of navigating. */
  pane?: ListPane;
  /** A `drawn` pane slides over its list and closes itself. */
  onClose?: () => void;
  onSelect?: (person: ScannerPerson) => void;
  requireBadge?: boolean;
} = {}) {
  const { activityId } = useLocalSearchParams<{ activityId?: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLocale();
  const sync = useScannerSync();
  const [query, setQuery] = useState("");
  const {
    prefs: { sort, groupByRole, roles: selectedRoles, eventAccessOnly },
    update: updatePrefs,
  } = usePeopleListPrefs();
  const [people, setPeople] = useState<ScannerPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const { firstRow, listProps: firstRowProps } = useFirstRowBelowBar();
  const listRef = useRef<FlatList<DirectoryRow>>(null);

  // SQLite is an offline backup: an online snapshot wins even if the local roster could not be
  // opened or written.
  const directory = sync.serverSnapshot?.people ?? people;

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
  const filter = useMemo(
    () => ({
      accessibilityLabel: t("scannerFilterGroups"),
      active: selectedRoles.length > 0 || eventAccessOnly || sort !== "name:asc" || groupByRole,
      items: filterItems,
      onSelect: selectFilter,
    }),
    [eventAccessOnly, filterItems, groupByRole, selectFilter, selectedRoles.length, sort, t],
  );
  // Its own bar item: iOS 26 would otherwise merge it with the search into one capsule.
  const paneItems = useMemo(
    () => [filterMenuBarItem({ ...filter, rows: filterItems })],
    [filter, filterItems],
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
  // Badge changes happen on a separately mounted screen; reload from SQLite on focus rather than
  // waiting for this screen's sync tick.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // `sync.error` is the background queue sync, whose transient failures must not flash over a
  // loaded list; it gets its own banner once auto-retry gives up.
  const loadError = sync.serverSnapshot ? null : error;
  const syncError = sync.autoRetryPaused ? sync.error : null;

  async function onRefresh() {
    try {
      // No local reload here: the sync hook attempts it, and a broken cache must not keep the
      // refresh spinning.
      await sync.sync();
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error());
    }
  }
  const filtered = useMemo(() => {
    const needle = query.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    return directory.filter((person) => {
      // An activity scan can only be logged against a badge.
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
    // At the top the first group's own heading is on screen, under the large title.
    if (!groupByRole || firstRow === 0) return undefined;
    for (let index = Math.min(firstRow, rows.length - 1); index >= 0; index--) {
      const row = rows[index];
      if (row && isHeaderRow(row)) {
        return `${(row as { header: string }).header} / ${(row as { count: number }).count}`;
      }
    }
    return undefined;
  }, [firstRow, groupByRole, rows]);

  const beginNavigation = useNavigationOnce();
  const openPerson = useCallback(
    (person: ScannerPerson) => {
      if (!pane && !beginNavigation()) return;
      if (activityId) {
        emitManualActivityScan(Number(activityId), person.badgeId!);
        safeBack(router, {
          pathname: "/activities/[id]",
          params: { id: activityId },
        });
        return;
      }
      if (pane && onSelect) {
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
    [activityId, beginNavigation, onSelect, pane, pathname, router],
  );

  const owner = pathname.includes("/others/")
    ? "/(tabs)/others/account"
    : pathname.includes("/activities/")
      ? "/(tabs)/schedule"
      : "/(tabs)/scan";

  return (
    <TitledPage
      title={t("scannerPeople")}
      subtitle={groupSubtitle}
      pane={pane}
      back={onClose ?? owner}
      actions={[{ filter }]}
      paneItems={paneItems}
      onRefresh={onRefresh}
      scrollRef={listRef}
      search={{
        label: t("scheduleSearch"),
        placeholder: t("scannerPeopleSearchPlaceholder"),
        query,
        onChange: setQuery,
      }}
    >
      {({ column, contentStyle, scroll, title }) => {
        const gutter = column.content.paddingHorizontal;
        return (
          <FlatList
            ref={listRef}
            testID="people-list"
            {...scroll}
            CellRendererComponent={firstRowProps.CellRendererComponent}
            onScroll={(event) => {
              scroll.onScroll(event);
              firstRowProps.onScroll(event);
            }}
            contentContainerStyle={{ ...contentStyle, paddingHorizontal: 0 }}
            data={rows}
            keyExtractor={(row) => ("header" in row ? `role:${row.header}` : String(row.userId))}
            ItemSeparatorComponent={({ leadingItem, trailingItem }) =>
              isHeaderRow(leadingItem) || isHeaderRow(trailingItem) ? null : (
                <Separator inset={gutter + 52} />
              )
            }
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={7}
            removeClippedSubviews
            ListHeaderComponent={
              <View style={{ gap: space.lg, paddingBottom: space.sm, paddingHorizontal: gutter }}>
                {title}
                {loadError && directory.length > 0 ? (
                  <RequestFeedback
                    error={loadError}
                    message={t("requestError")}
                    onRetry={() => void onRefresh()}
                  />
                ) : null}
                {syncError && isSyncConflict(syncError) ? (
                  <RequestFeedback
                    error={retriableSyncFailure(syncError)}
                    message={t("scannerSyncRejected")}
                    onRetry={() => void sync.sync()}
                  />
                ) : null}
                {syncError && !isSyncConflict(syncError) ? (
                  <OfflineNotice onReconnect={async () => Boolean(await sync.sync())} />
                ) : null}
              </View>
            }
            ListEmptyComponent={
              loading || (directory.length === 0 && sync.syncing) ? (
                <RequestFeedback loading />
              ) : (loadError || (syncError && isSyncConflict(syncError))) &&
                directory.length === 0 ? (
                <RequestFeedback
                  error={loadError ?? (syncError && retriableSyncFailure(syncError))}
                  message={t("requestError")}
                  onRetry={() => void onRefresh()}
                />
              ) : directory.length > 0 ? (
                <NoResultsState
                  onClear={
                    selectedRoles.length > 0 || eventAccessOnly
                      ? () => selectFilter("all")
                      : undefined
                  }
                />
              ) : (
                <EmptyState
                  icon="person.2"
                  art="contacts"
                  title={t("scannerNoSyncedUsers")}
                  action={{ label: t("scannerSync"), onPress: () => void onRefresh() }}
                />
              )
            }
            renderItem={({ item }) =>
              "header" in item ? (
                <View style={{ paddingHorizontal: gutter, paddingTop: space.md }}>
                  <GroupHeader title={item.header} count={item.count} />
                </View>
              ) : (
                <PersonRow gutter={gutter} person={item} onPress={openPerson} />
              )
            }
          />
        );
      }}
    </TitledPage>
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
  useColorScheme();
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  const fullName = [person.name, person.surname].filter(Boolean).join(" ");
  const displayName = fullName || person.email;
  // Skipped when the email already stands in for a missing name above.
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
          {roleDisplayName(person.role, t)}, {person.badgeId ?? t("scannerNoBadge")}
        </Text>
        {participantWarning ? (
          <View style={{ alignItems: "center", flexDirection: "row", gap: 5 }}>
            <SymbolView
              name="exclamationmark.circle.fill"
              tintColor={colors.destructiveText}
              size={13}
              accessible={false}
            />
            <Text
              numberOfLines={accessibilityText ? undefined : 1}
              style={{
                color: colors.destructiveText,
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
