import { roleAudienceId } from "@hackos/shared/schedule-form";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import Stack from "expo-router/stack";
import {
  Children,
  type ComponentProps,
  isValidElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ActivityAction, ActivityActions } from "@/components/activity-actions";
import { ActivityBackdrop, ActivityHero, washSurface } from "@/components/activity-hero";
import { ActivityStatus } from "@/components/activity-status";
import { AppRefreshControl } from "@/components/app-refresh-control";
import {
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { MarkdownText } from "@/components/markdown-text";
import { SectionTitle } from "@/components/page-section";
import { PANE_BLEED_OVERSHOOT, PaneNativeStack } from "@/components/pane-native-stack";
import { PersonAvatar } from "@/components/person-avatar";
import { ProfileRows } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import {
  ScheduleFormModal,
  scheduleItemToForm,
  scheduleItemToTranslations,
} from "@/components/schedule-form-modal";
import { ScreenState } from "@/components/screen-state";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView } from "@/components/symbol";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { planActivityActions } from "@/lib/activity-action-plan";
import { addActivityToCalendar } from "@/lib/activity-calendar";
import { eventZoneHint, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useBookCrease } from "@/lib/fold-region";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { safeBack, useBackMenuTitle } from "@/lib/navigation";
import type { PaneBarItem } from "@/lib/pane-header-items";
import { seedCompanies, seedPeople } from "@/lib/profile-seed";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import {
  type AdminScheduleItem,
  collapseBlankLines,
  fetchAdminSchedule,
  fetchPublicSchedule,
  fetchScheduleAudienceRoles,
  resolveScheduleText,
  SCHEDULE_FRESH_MS,
  SCHEDULE_POLL_MS,
  type ScheduleInput,
  type ScheduleOwner,
  scheduleLiveStatus,
  scheduleTypeLabel,
  updateScheduleItem,
  upsertScheduleItem,
} from "@/lib/schedule";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { canManageSchedule, canReadFullSchedule, canScanActivities } from "@/lib/tabs";
import { useCachedApi } from "@/lib/use-cached-api";
import { useRsvpAttending } from "@/lib/use-rsvp-attending";
import { useScheduleNotifications } from "@/lib/use-schedule-notifications";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { listDetailLayout } from "@/lib/window-size";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";
import { useParticipantLayout } from "@/theme/layout-participant";
import { PANE_BAR_INSET } from "@/theme/screen-title";

const CONTENT_PADDING = 20;
const OWNER_AVATAR = 36;
const TITLE_PADDING = space.sm;
/** Scroll distance the large title must move back before the bar's compact title and Edit leave. */
const TITLE_HYSTERESIS = 8;
/** The staff sheet's grabber and title, which scrolled content passes under. */

/**
 * One schedule item. As a route it owns its native header; `embedded` (the detail pane of a
 * two-pane Schedule on an expanded window) draws a plain title row instead and has no back.
 */
/** Slot width of a native bar action grouped with another, as in the Schedule bar. */
const NATIVE_BAR_GROUP_WIDTH = 50;

export function ScheduleDetailScreen({
  id: idProp,
  embedded = false,
  columnMaxWidth,
  editSignal = 0,
  onScrollOffset,
  topInset = 0,
  nativePane: nativePaneProp = false,
  barItems,
}: {
  id?: string;
  embedded?: boolean;
  /** Embedded: the content column's width; the page wash still fills the pane. */
  columnMaxWidth?: number;
  /** Bumped by the host (the side-column pencil) to open the editor. */
  editSignal?: number;
  /** Embedded: reports the scroll offset so the host can fade in its top band. */
  onScrollOffset?: (offset: number) => void;
  /** Embedded: the host's top band the content starts below. */
  topInset?: number;
  /** Embedded on iOS: the pane is its own native stack, so its bar holds the actions and the collapsed title. */
  nativePane?: boolean;
  /** Embedded native pane: the host's own trailing bar items, after this screen's. */
  barItems?: PaneBarItem[];
}) {
  const params = useLocalSearchParams<{ id: string; title?: string }>();
  const id = idProp ?? params.id;
  // The list that opened this page already showed the title: use it while the item loads.
  const knownTitle = idProp ? undefined : params.title;
  const router = useRouter();
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const side = useSideInsets();
  const insets = useSafeAreaInsets();
  const readable = useParticipantLayout("form");
  const tabBarBottomInset = useRouterTabBarBottomInset();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const crease = useBookCrease();
  const twoPane = listDetailLayout(windowWidth, windowHeight, Platform.OS, crease).enabled;
  const canManage = canManageSchedule(me?.capabilities ?? []);
  const canReadFull = canReadFullSchedule(me?.capabilities ?? []);
  const focusedRef = useRef(false);
  const streamDownRef = useRef<() => boolean>(() => true);
  const whileFocused = useCallback(() => focusedRef.current && streamDownRef.current(), []);
  const { data, loading, error, staleSince, load, loadIfStale, setData } = useCachedApi(
    "schedule",
    fetchPublicSchedule,
    // The list already fetched and stored it: open from that copy, then revalidate.
    { cacheFirst: true, pollMs: SCHEDULE_POLL_MS, pollWhen: whileFocused },
  );
  // Schedule edits arrive over the payload-free stream; the poll is only a
  // backup while that stream is disconnected.
  streamDownRef.current = useStreamRefresh(() => void load(), { publicContent: true });
  const notifications = useScheduleNotifications(data ?? []);
  const [editing, setEditing] = useState(false);
  // iOS draws the large title in the content and the compact one in the bar once it scrolls under.
  const [titleBottom, setTitleBottom] = useState<number | null>(null);
  const [titleShown, setTitleShown] = useState(false);
  const {
    progress: titleProgress,
    ref: nameRef,
    update: revealTitle,
    shown: nameShown,
  } = useNameReveal(useBarCentreY());
  const nameFade = useLargeTitleFade(titleProgress);
  const nativeEdge = hasNativeScrollEdge();
  const nativePane = embedded && nativePaneProp;
  const [paneBarHeight, setPaneBarHeight] = useState(0);
  // Where the content starts under the bar: the pane's own bar, or the route's native one.
  useEffect(() => {
    if (!nativePane && !embedded) setTitleShown(nameShown);
  }, [nameShown, nativePane, embedded]);
  const topBand = nativePane ? paneBarHeight : insets.top + 44;
  const largeTitleInContent = !embedded || nativePane;
  // The reminder starts as the page's own action and moves into the bar once it scrolls away.
  const dark = useColorScheme() === "dark";
  const [adminItem, setAdminItem] = useState<AdminScheduleItem | null>(null);
  useEffect(() => {
    if (editSignal > 0) setEditing(true);
  }, [editSignal]);
  const [refreshing, setRefreshing] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);
  // Unfolding while on this screen: the Schedule shows the list beside this activity instead. A sheet
  // or form over the detail would be dismissed with it, so the hop waits until the detail is
  // focused again with nothing open, and still lands then.
  const focused = useIsFocused();
  useEffect(() => {
    if (embedded || !twoPane || !id || !focused || editing || staffOpen) return;
    router.dismissTo({
      pathname: "/(tabs)/schedule",
      params: { select: String(id), selectNonce: String(Date.now()) },
    });
  }, [embedded, twoPane, id, focused, editing, staffOpen, router]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      // Schedule changes arrive over the stream: a recent read needs no request on focus.
      if (streamDownRef.current()) void load();
      else void loadIfStale(SCHEDULE_FRESH_MS);
      return () => {
        focusedRef.current = false;
      };
    }, [load, loadIfStale]),
  );

  const deletedId = useRef<number | null>(null);
  const leaveDeleted = useCallback(() => {
    const id = deletedId.current;
    if (id === null) return;
    deletedId.current = null;
    setAdminItem(null);
    setData((current) => current?.filter((candidate) => candidate.id !== id) ?? current);
    if (!embedded) safeBack(router, "/(tabs)/schedule");
  }, [embedded, router, setData]);
  // Going back while the editor's route is still up would only close the editor.
  useFocusEffect(leaveDeleted);

  useEffect(() => {
    void notifications.load();
  }, [notifications.load]);

  // `data` changes on every refresh and after a save, so the staff copy
  // (owners, drafts, translations) is re-read along with it.
  const [adminError, setAdminError] = useState<Error | null>(null);
  const loadAdmin = useCallback(async () => {
    try {
      const items = await fetchAdminSchedule();
      setAdminItem(items.find((candidate) => String(candidate.id) === id) ?? null);
      setAdminError(null);
    } catch (cause) {
      // Keep the last staff copy, but say so: editing needs a current one.
      setAdminError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }, [id]);
  useEffect(() => {
    void data;
    if (!canReadFull) {
      setAdminItem(null);
      setAdminError(null);
      return;
    }
    void loadAdmin();
  }, [canReadFull, loadAdmin, data]);

  // Editing waits for the staff copy; without it the tap would do nothing.
  const waitingForStaffCopy = editing && !adminItem;
  useEffect(() => {
    if (waitingForStaffCopy && canReadFull) void loadAdmin();
  }, [waitingForStaffCopy, canReadFull, loadAdmin]);

  const rsvp = useRsvpAttending(id, canManage, data);

  const rawItem = data?.find((candidate) => String(candidate.id) === id) ?? null;
  // H50 extension: resolve into the viewer's language here so the rest of
  // this screen keeps reading plain item.title/item.description unchanged.
  const item = rawItem ? { ...rawItem, ...resolveScheduleText(rawItem, language) } : null;
  const reminderOn = item && notifications.ready ? notifications.isEntrySubscribed(item) : null;
  const glassAvailable = isRealLiquidGlassAvailable();

  async function saveEdit(
    values: ScheduleInput,
    _pendingOwners: ({ userId: number } | { freeTextName: string })[],
  ): Promise<AdminScheduleItem> {
    if (!item) throw new Error("No schedule item to edit");
    return updateScheduleItem(item.id, values);
  }

  function finishEditSave(updated: AdminScheduleItem) {
    setAdminItem((current) => ({ ...updated, owners: current?.owners ?? [] }));
    setData((current) => upsertScheduleItem(current, updated));
    setEditing(false);
  }
  function finishDelete(id: number) {
    setEditing(false);
    deletedId.current = id;
    // Android's editor is a modal over this screen; on iOS it is a route still on top of it.
    if (embedded || process.env.EXPO_OS !== "ios") leaveDeleted();
  }

  // The admin endpoint returns the canonical columns too. Resolve its
  // translated fields before using it for the staff detail view (H50).
  const detailItem = adminItem
    ? { ...adminItem, ...resolveScheduleText(adminItem, language) }
    : item;
  // A speaker's or company's page opens on what these rows show (#935), from memory only.
  const speakers = detailItem?.speakers;
  const companies = detailItem?.enterprises;
  useEffect(() => {
    seedPeople(
      (speakers ?? []).map((speaker) => ({
        userId: speaker.userId,
        displayName: speaker.name,
        photoUrl: speaker.avatarUrl,
      })),
    );
    seedCompanies(companies ?? []);
  }, [speakers, companies]);
  const staffItem = adminItem ?? (item?.notes !== undefined ? item : null);
  const hasStaffItem = staffItem !== null && staffItem !== undefined;
  const [audienceRoles, setAudienceRoles] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    if (!staffOpen || !hasStaffItem) return;
    let cancelled = false;
    void fetchScheduleAudienceRoles()
      .then((roles) => {
        if (!cancelled) setAudienceRoles(roles);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [staffOpen, hasStaffItem]);
  const showStaffPublishAt = staffItem?.visibility === "hidden";
  const eventZone = useEventTimeZone();
  const zoneHint = eventZoneHint(language, eventZone);
  const startsAt = detailItem ? new Date(detailItem.startsAt) : null;
  const endsAt = detailItem ? new Date(detailItem.endsAt) : null;
  const clock = { hour: "2-digit", minute: "2-digit" } as const;
  const date = startsAt
    ? formatEventTime(
        startsAt,
        language,
        { weekday: "long", day: "numeric", month: "long" },
        eventZone,
      )
    : undefined;
  // The title is centered in the space between the back circle and the actions, which are one
  // or two buttons wide depending on the account's permissions.
  const hasEditAction = canManage && glassAvailable;
  const barReminder = titleShown && reminderOn !== null;
  const actionsWidth =
    (barReminder ? (hasEditAction ? NATIVE_BAR_GROUP_WIDTH : 44) : 0) +
    (hasEditAction ? NATIVE_BAR_GROUP_WIDTH : 0);
  // The native bar holds the back button and the actions: the title sits between them, inside the side column.
  const _titleStart = 16 + 44 + 12 + (embedded ? 0 : side.left);
  const titleEnd = 16 + actionsWidth + 12 + (embedded ? 0 : side.right);
  const shownTitle = item?.title ?? knownTitle ?? t("scheduleDetails");
  useBackMenuTitle(embedded ? null : shownTitle);
  const companyItems = (detailItem?.enterprises ?? []).map((company) => ({
    key: String(company.id),
    name: company.name,
    uri: company.logoUrl,
    href: `/companies/${company.id}` as const,
  }));
  const time =
    startsAt && endsAt
      ? [
          `${formatEventTime(startsAt, language, clock, eventZone)} – ${formatEventTime(endsAt, language, clock, eventZone)}`,
          zoneHint,
        ]
          .filter(Boolean)
          .join(", ")
      : "";

  const live = detailItem ? scheduleLiveStatus(detailItem, now, t) : null;
  const status = live ? `${live.label} ${live.time}` : null;
  const scanActivityId =
    detailItem?.requiresScan && canScanActivities(me?.capabilities ?? [])
      ? detailItem.activityId
      : null;
  const hasStaffSheet = Boolean(staffItem || detailItem?.contactNote || detailItem?.owners?.length);
  const staffSheetTitle = t(staffItem ? "scheduleStaffInformation" : "scheduleOwnersLabel");

  const plan = detailItem
    ? planActivityActions({
        now,
        startsAt: detailItem.startsAt,
        endsAt: detailItem.endsAt,
        reminderOn,
        canScan: Boolean(scanActivityId),
        canEdit: canManage,
        hasStaffSheet,
      })
    : [];
  const actions = plan.flatMap(({ key, primary }): ActivityAction[] => {
    if (!item) return [];
    const base = { key, primary };
    if (key === "reminder")
      return [
        {
          ...base,
          icon: reminderOn ? "bell.fill" : "bell",
          label: t(reminderOn ? "scheduleReminderSet" : "scheduleRemindMe"),
          accessibilityLabel: t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", {
            name: item.title,
          }),
          selected: Boolean(reminderOn),
          onPress: () => void notifications.toggleEntry(item),
        },
      ];
    if (key === "calendar")
      return [
        {
          ...base,
          icon: "calendar.badge.plus",
          label: t("scheduleCalendarAction"),
          accessibilityLabel: t("scheduleAddToCalendar"),
          onPress: () =>
            void addActivityToCalendar(item)
              .then((opened) => {
                if (!opened) Alert.alert(t("scheduleCalendarError"), t("scheduleCalendarUpdate"));
              })
              .catch((cause) =>
                Alert.alert(
                  t("scheduleCalendarError"),
                  cause instanceof Error ? cause.message : undefined,
                ),
              ),
        },
      ];
    if (key === "edit")
      return [
        {
          ...base,
          icon: "pencil",
          label: t("edit"),
          accessibilityLabel: t("scheduleEdit"),
          onPress: () => setEditing(true),
        },
      ];
    if (key === "scanner")
      return [
        {
          ...base,
          icon: "wave.3.right",
          label: t("scheduleScannerAction"),
          onPress: () =>
            router.push({ pathname: "/activities/[id]", params: { id: String(scanActivityId) } }),
        },
      ];
    return [
      {
        ...base,
        // Android's symbol table maps only the filled badge.
        icon: staffItem
          ? process.env.EXPO_OS === "android"
            ? "person.badge.key.fill"
            : "person.badge.key"
          : "person.crop.circle",
        label: t(staffItem ? "scheduleStaffAction" : "scheduleContactAction"),
        onPress: () => setStaffOpen(true),
      },
    ];
  });

  // Native pane: the list pane's own bar composition (fixed scroll header, soft edge blur) so both
  // bars sit at the same height. The compact title is its leading item once the large one has
  // scrolled away; Edit joins it faded in, the reminder stays on its tile, so the bar never overflows.
  // The pane overshoots the reported column by `PANE_BLEED_OVERSHOOT` (see PaneNativeStack).
  const bleed = nativePane ? side.right : 0;
  // The mark scrolls with the content but is drawn in the pane-wide backdrop, so it reaches the same edges as the wash.
  const heroScroll = useSharedValue(0);
  const heroStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -heroScroll.value }] }));
  const bleedPadding = bleed > 0 ? bleed + PANE_BLEED_OVERSHOOT : 0;
  const [titleEverShown, setTitleEverShown] = useState(false);
  useEffect(() => {
    if (titleShown) setTitleEverShown(true);
  }, [titleShown]);
  const paneRootOptions = useMemo(
    () => ({
      // Until the large title first scrolls away the bar's title is blank, so none shows through it.
      ...fixedScrollHeaderOptions(titleEverShown ? shownTitle : " "),
      // Mounted with the pencil once the large title scrolls away; the system animates the item in.
      // A Reanimated opacity inside a native bar item never left 0, so the title stayed invisible.
      unstable_headerLeftItems: () =>
        titleShown
          ? [
              {
                type: "custom" as const,
                element: (
                  <Text
                    accessibilityRole="header"
                    ellipsizeMode="tail"
                    numberOfLines={1}
                    style={{ ...type.body, color: colors.label, fontWeight: "600" }}
                  >
                    {shownTitle}
                  </Text>
                ),
                hidesSharedBackground: true,
              },
            ]
          : [],
      // Edit joins the bar as a real glass item once its tile scrolls away (a native item cannot take
      // a wrapper without losing its glass, so the system animates it in). The reminder stays on its tile:
      // the host's alerts bell already sits in the bar or the system column, and two bells confuse.
      unstable_headerRightItems: () => [
        ...(item && hasEditAction && titleShown
          ? [
              {
                type: "button" as const,
                label: t("scheduleEdit"),
                accessibilityLabel: t("scheduleEdit"),
                icon: { type: "sfSymbol" as const, name: "pencil" as const },
                onPress: () => setEditing(true),
              },
            ]
          : []),
        ...(barItems ?? []),
        // The bar runs under the column too: a trailing gap keeps its actions out of it.
        ...(bleedPadding > 0
          ? [{ type: "spacing" as const, spacing: bleedPadding - PANE_BAR_INSET }]
          : []),
      ],
    }),
    [barItems, bleedPadding, hasEditAction, item, shownTitle, t, titleEverShown, titleShown],
  );
  // With a system column the pane runs under it; its content stays clear of it.

  const pane = (
    <>
      {detailItem && embedded && !nativePane ? (
        <SideBleed edge="right">
          <ActivityBackdrop dark={dark} type={detailItem.type} />
        </SideBleed>
      ) : null}
      {detailItem && !embedded ? (
        <SideBleed>
          <ActivityBackdrop dark={dark} type={detailItem.type} />
        </SideBleed>
      ) : null}
      <ScrollEdge enabled={nativeEdge && !embedded}>
        <ScrollView
          testID="schedule-detail-scroll"
          contentInsetAdjustmentBehavior="never"
          onScroll={(event) => {
            const offset = event.nativeEvent.contentOffset.y;
            if (nativePane) heroScroll.value = offset;
            if (embedded && !nativePane) onScrollOffset?.(offset);
            else {
              // As the large title's own text leaves, not the padding under it.
              // The title block is measured inside the content, below the bar's own padding.
              if (!nativePane) {
                revealTitle();
              } else if (titleBottom !== null) {
                const crossed =
                  (nativePane ? offset : offset + topBand) - (titleBottom - TITLE_PADDING);
                // Hysteresis: a scroll hovering at the threshold must not flip the bar items back and forth.
                if (crossed > 0) setTitleShown(true);
                else if (crossed < -TITLE_HYSTERESIS) setTitleShown(false);
              }
            }
          }}
          scrollEventThrottle={16}
          refreshControl={
            <AppRefreshControl onRefresh={() => void onRefresh()} refreshing={refreshing} />
          }
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: Math.max(40, tabBarBottomInset + 24),
            // Embedded in the two-pane layout the pane already bounds the column.
            ...(nativePane
              ? { paddingRight: bleedPadding }
              : embedded
                ? { paddingRight: side.right + 48 }
                : { paddingLeft: side.left, paddingRight: side.right }),
            paddingTop: nativePane ? topBand : embedded ? topInset + 8 : insets.top + 44,
          }}
          // The pane borders the system's side column: its wash and mark run under it.
          style={{ flex: 1, marginRight: embedded && !nativePane ? -(side.right + 48) : 0 }}
        >
          {detailItem && !nativePane ? <ActivityHero dark={dark} type={detailItem.type} /> : null}
          {/* The wash and its mark belong to the whole pane; only the text is bounded. */}
          <View
            style={
              embedded
                ? {
                    alignSelf: "flex-start",
                    maxWidth: columnMaxWidth,
                    paddingHorizontal: CONTENT_PADDING,
                    width: "100%",
                  }
                : readable.content
            }
          >
            <View
              // A native pane starts just under its own bar; the phone's hero padding would leave a band.
              style={{
                paddingBottom: TITLE_PADDING,
                paddingTop: nativePane ? space.sm : space.xxl * 2,
              }}
              onLayout={(event) => {
                const { y, height } = event.nativeEvent.layout;
                setTitleBottom(y + height);
              }}
            >
              <View style={{ gap: space.xxs }}>
                {detailItem?.type ? (
                  <Text style={[noTextShadow, type.subhead, { color: colors.secondaryLabel }]}>
                    {scheduleTypeLabel(detailItem.type, t)}
                  </Text>
                ) : null}
                {largeTitleInContent ? (
                  <Animated.Text
                    accessibilityRole="header"
                    ref={nameRef}
                    style={[type.largeTitle, { color: colors.label }, nativePane ? null : nameFade]}
                  >
                    {shownTitle}
                  </Animated.Text>
                ) : null}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <StaleDataBanner updatedAt={staleSince} />
              {adminError && (editing || !adminItem) && canReadFull ? (
                <RequestFeedback error={adminError} onRetry={() => void loadAdmin()} />
              ) : null}
              {notifications.error ? (
                <RequestFeedback
                  error={notifications.error}
                  message={t("scheduleReminderError")}
                  onRetry={notifications.retry}
                />
              ) : null}
            </View>

            {!item ? (
              loading && !data ? (
                <RequestFeedback loading />
              ) : error && !data ? (
                <RequestFeedback error={error} onRetry={() => void load()} />
              ) : (
                <ScreenState
                  notFound
                  icon="calendar.badge.exclamationmark"
                  title={t("scheduleDetails")}
                  description={t("scheduleItemUnavailable")}
                />
              )
            ) : (
              <View style={{ gap: 24 }}>
                <View>
                  {companyItems.length === 1 ? (
                    <ProfileRows compact kind="sponsor" items={companyItems} />
                  ) : null}
                  {startsAt && endsAt && date ? (
                    <View
                      accessible
                      accessibilityLabel={[t("scheduleDate"), date, time, status]
                        .filter(Boolean)
                        .join(", ")}
                      style={{ gap: space.xxs, paddingBottom: space.sm }}
                    >
                      <Text style={[noTextShadow, type.headline, { color: colors.secondaryLabel }]}>
                        {date}
                      </Text>
                      <View style={{ alignItems: "baseline", flexDirection: "row", gap: space.sm }}>
                        <Text
                          selectable
                          style={[
                            noTextShadow,
                            type.title3,
                            {
                              color: colors.label,
                              fontVariant: ["tabular-nums"],
                              fontWeight: "700",
                            },
                          ]}
                        >
                          {formatEventTime(startsAt, language, clock, eventZone)}
                        </Text>
                        <Text
                          selectable
                          style={[
                            noTextShadow,
                            type.body,
                            { color: colors.secondaryLabel, fontVariant: ["tabular-nums"] },
                          ]}
                        >
                          {`– ${formatEventTime(endsAt, language, clock, eventZone)}`}
                        </Text>
                      </View>
                      {live ? <ActivityStatus {...live} /> : null}
                      {zoneHint ? (
                        <Text
                          style={[noTextShadow, type.caption, { color: colors.secondaryLabel }]}
                        >
                          {zoneHint}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                <ActivityActions actions={actions} />

                {item.location ? (
                  <LocationSection heading={t("scheduleLocation")} location={item.location} />
                ) : null}

                {detailItem?.description ? (
                  <View style={{ gap: 10 }}>
                    <SectionTitle>{t("scheduleDescription")}</SectionTitle>
                    <MarkdownText>{detailItem.description}</MarkdownText>
                  </View>
                ) : null}

                {(detailItem?.speakers ?? []).length + (detailItem?.guestSpeakers ?? []).length >
                0 ? (
                  <View style={{ gap: space.xs }}>
                    <SectionTitle>{t("scheduleSpeakers")}</SectionTitle>
                    <ProfileRows
                      items={[
                        ...(detailItem?.speakers ?? []).map((speaker) => ({
                          key: String(speaker.userId),
                          userId: speaker.userId,
                          name: speaker.name,
                          firstName: speaker.firstName,
                          surname: speaker.surname,
                          uri: speaker.avatarUrl,
                          subtitle:
                            speaker.enterprises.map((company) => company.name).join(" · ") || null,
                          href: `/people/${speaker.userId}` as const,
                        })),
                        ...(detailItem?.guestSpeakers ?? []).map((name) => ({
                          key: `guest:${name}`,
                          name,
                          uri: null,
                        })),
                      ]}
                    />
                  </View>
                ) : null}

                {companyItems.length > 1 ? (
                  <View style={{ gap: space.xs }}>
                    <SectionTitle>{t("scheduleCompanies")}</SectionTitle>
                    <ProfileRows kind="sponsor" items={companyItems} />
                  </View>
                ) : null}
              </View>
            )}
          </View>
        </ScrollView>
      </ScrollEdge>
    </>
  );

  const screenView = (
    <>
      {!embedded ? (
        <>
          {router.canGoBack() ? null : (
            // A cold deep link has no history, so the native bar has no back to show.
            <Stack.Toolbar placement="left">
              <Stack.Toolbar.Button
                icon="chevron.backward"
                accessibilityLabel={t("back")}
                onPress={() => safeBack(router, "/(tabs)/schedule")}
              />
            </Stack.Toolbar>
          )}
          <Stack.Toolbar placement="right">
            {item && reminderOn !== null ? (
              <Stack.Toolbar.Button
                icon={reminderOn ? "bell.fill" : "bell"}
                accessibilityLabel={t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", {
                  name: item.title,
                })}
                selected={reminderOn}
                onPress={() => void notifications.toggleEntry(item)}
              />
            ) : null}
            {item && hasEditAction ? (
              <Stack.Toolbar.Button
                icon="pencil"
                accessibilityLabel={t("scheduleEdit")}
                onPress={() => setEditing(true)}
              />
            ) : null}
          </Stack.Toolbar>
        </>
      ) : null}
      {!embedded && titleShown && detailItem ? (
        <ScrollBarTitle
          nativeEdge={nativeEdge}
          progress={titleProgress}
          title={shownTitle}
          end={titleEnd}
          backdrop={<ActivityBackdrop dark={dark} type={detailItem.type} />}
        />
      ) : null}
      {nativePane ? <PaneBarHeight onChange={setPaneBarHeight} /> : null}
      {nativePane ? (
        pane
      ) : (
        <View style={{ backgroundColor: colors.background, flex: 1 }}>{pane}</View>
      )}

      {staffOpen ? (
        <TitledGlassSheet title={staffSheetTitle} onClose={() => setStaffOpen(false)}>
          {staffItem ? (
            <>
              <View style={{ gap: space.sm }}>
                {rsvp.error ? (
                  <RequestFeedback error={rsvp.error} onRetry={() => void rsvp.load()} />
                ) : null}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                  <StatTile
                    icon="person.2.fill"
                    label={t("scheduleFilterAudience")}
                    value={scheduleAudienceSummary(staffItem, audienceRoles, t)}
                  />
                  {rsvp.count !== null ? (
                    <StatTile
                      icon="checkmark.circle.fill"
                      label={t("scheduleRsvpAttending")}
                      value={String(rsvp.count)}
                    />
                  ) : null}
                  {adminItem ? (
                    <StatTile
                      icon="qrcode"
                      label={t("scheduleRequiresScanLabel")}
                      value={adminItem.requiresScan ? t("yesLabel") : t("noLabel")}
                    />
                  ) : null}
                  {staffItem.visibility ? (
                    <StatTile
                      icon="eye.fill"
                      label={t("scheduleVisibilityLabel")}
                      value={staffItem.visibility === "shown" ? t("yesLabel") : t("noLabel")}
                    />
                  ) : null}
                  {showStaffPublishAt ? (
                    <StatTile
                      icon="clock.fill"
                      label={t("schedulePublishAtLabel")}
                      value={
                        staffItem.publishAt
                          ? formatEventTime(
                              staffItem.publishAt,
                              language,
                              { dateStyle: "medium", timeStyle: "short" },
                              eventZone,
                            )
                          : t("accountNotSet")
                      }
                    />
                  ) : null}
                </View>
              </View>

              {staffItem.notes ? (
                <DetailTextSection label={t("scheduleNotesLabel")} value={staffItem.notes} />
              ) : null}
            </>
          ) : null}

          {/* contactNote/owners: sent for sponsors too (public payload), so
                render straight off `detailItem` rather than gating behind
                staffItem (staff-only), or sponsors never see the contact info
                the API already sent them. */}
          {detailItem?.contactNote ? (
            <DetailTextSection
              label={t("scheduleContactNoteLabel")}
              value={detailItem.contactNote}
            />
          ) : null}
          {detailItem?.owners ? (
            <DetailCard title={t("scheduleOwnersLabel")}>
              {detailItem.owners.length > 0 ? (
                detailItem.owners.map((owner) => <OwnerRow key={owner.id} owner={owner} />)
              ) : (
                <Text
                  style={[
                    noTextShadow,
                    {
                      color: colors.secondaryLabel,
                      fontSize: type.callout.fontSize,
                      paddingVertical: space.md,
                    },
                  ]}
                >
                  {t("scheduleOwnersEmpty")}
                </Text>
              )}
            </DetailCard>
          ) : null}
        </TitledGlassSheet>
      ) : null}

      {editing && adminItem ? (
        <ScheduleFormModal
          visible
          onClose={() => {
            setEditing(false);
          }}
          initial={scheduleItemToForm(adminItem, language)}
          initialTranslations={scheduleItemToTranslations(adminItem, language)}
          scheduleId={adminItem.id}
          initialOwners={adminItem.owners}
          initialSpeakers={adminItem.speakers?.map(({ userId, name }) => ({ userId, name }))}
          initialEnterpriseIds={adminItem.enterprises?.map((company) => company.id)}
          onSaved={finishEditSave}
          onDeleted={finishDelete}
          onSubmit={saveEdit}
        />
      ) : null}
    </>
  );
  if (!nativePane) return screenView;
  return (
    <>
      {/* Behind the pane stack, not inside it: the stack is inset from the divider and the window
          edge, so a wash drawn in its screen would stop short of both. */}
      {detailItem ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <SideBleed edge="right">
            <ActivityBackdrop dark={dark} type={detailItem.type} />
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, heroStyle]}>
              <ActivityHero dark={dark} type={detailItem.type} />
            </Animated.View>
          </SideBleed>
        </View>
      ) : null}
      <PaneNativeStack bleedRight={bleed} enabled rootOptions={paneRootOptions} transparent>
        {screenView}
      </PaneNativeStack>
    </>
  );
}

/** Reports the pane bar's height from inside the pane's own screen, where the context lives. */
function PaneBarHeight({ onChange }: { onChange: (height: number) => void }) {
  const height = useContext(HeaderHeightContext) ?? 0;
  useEffect(() => onChange(height), [height, onChange]);
  return null;
}

function scheduleAudienceSummary(
  item: Pick<AdminScheduleItem, "audiences">,
  roles: { id: number; name: string }[],
  t: ReturnType<typeof useLocale>["t"],
): string {
  if (item.audiences.length === 0) return t("scheduleAudienceEveryone");
  const names = item.audiences.flatMap((tag) => {
    const id = roleAudienceId(tag);
    const name = roles.find((role) => role.id === id)?.name;
    return name ? [name] : [];
  });
  return names.length > 0 ? names.join(", ") : "…";
}

function ownerDisplayName(owner: ScheduleOwner): string {
  if (owner.freeTextName) return owner.freeTextName;
  return [owner.name, owner.surname].filter(Boolean).join(" ").trim() || owner.email || "";
}

function DetailTextSection({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle>{label}</SectionTitle>
      <Text
        selectable
        style={[
          noTextShadow,
          { color: colors.label, fontSize: type.callout.fontSize, lineHeight: 24 },
        ]}
      >
        {collapseBlankLines(value)}
      </Text>
    </View>
  );
}

/** A titled grouped card with a separator between each of its rows. */
function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>{title}</SectionTitle>
      <View
        style={{
          backgroundColor: washSurface ?? colors.surface,
          borderCurve: "continuous",
          borderRadius: radius.container,
          paddingHorizontal: space.lg,
        }}
      >
        {rows.map((row, index) => (
          <View
            key={isValidElement(row) ? row.key : index}
            style={{
              borderTopColor: colors.separator,
              borderTopWidth: index > 0 ? 0.5 : 0,
            }}
          >
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

/** The place block: a heading over a hairline, the place's name large, the rest of the address quiet. */
function LocationSection({ heading, location }: { heading: string; location: string }) {
  const [name, ...rest] = location.split(",");
  const address = rest.join(",").trim();
  return (
    <View accessible accessibilityLabel={`${heading}, ${location}`} style={{ gap: space.sm }}>
      <SectionTitle>{heading}</SectionTitle>
      <View style={{ backgroundColor: colors.separator, height: StyleSheet.hairlineWidth }} />
      <View style={{ gap: space.xxs, paddingTop: space.xs }}>
        <Text selectable style={[noTextShadow, type.body, { color: colors.label }]}>
          {(name ?? location).trim()}
        </Text>
        {address ? (
          <Text selectable style={[noTextShadow, type.subhead, { color: colors.secondaryLabel }]}>
            {address}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** H59: a coordinator, with their photo or generated mascot (also for a name with no account). */
function OwnerRow({ owner }: { owner: ScheduleOwner }) {
  const name = ownerDisplayName(owner);
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <PersonAvatar
        size={OWNER_AVATAR}
        userId={owner.userId ?? undefined}
        name={name}
        uri={owner.userId !== null ? `/api/users/${owner.userId}/photo` : null}
      />
      <View style={{ flex: 1, gap: space.hair }}>
        <Text selectable style={[noTextShadow, { ...type.body, color: colors.label }]}>
          {name}
        </Text>
        {owner.email && owner.email !== name ? (
          <Text
            selectable
            style={[noTextShadow, { ...type.compact, color: colors.secondaryLabel }]}
          >
            {owner.email}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** One staff fact, two to a row. */
function StatTile({
  icon,
  label,
  value,
}: {
  icon: ComponentProps<typeof SymbolView>["name"];
  label: string;
  value: string;
}) {
  return (
    <View
      style={{
        backgroundColor: washSurface ?? colors.surface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexBasis: "45%",
        flexGrow: 1,
        gap: space.xxs,
        maxWidth: "100%",
        minWidth: 0,
        padding: space.lg,
      }}
    >
      <SymbolView accessible={false} name={icon} size={18} tintColor={colors.accent} />
      <Text selectable style={[noTextShadow, type.headline, { color: colors.label }]}>
        {value}
      </Text>
      <Text style={[noTextShadow, type.footnote, { color: colors.secondaryLabel }]}>{label}</Text>
    </View>
  );
}
