import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import {
  Children,
  type ComponentProps,
  isValidElement,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Alert, ScrollView, Text, useColorScheme, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ActivityAction, ActivityActions } from "@/components/activity-actions";
import { ActivityBackdrop, ActivityHero, washSurface } from "@/components/activity-hero";
import { ActivityStatus } from "@/components/activity-status";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { FloatingBackButton } from "@/components/floating-back-button";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import { MarkdownText } from "@/components/markdown-text";
import { NativeFormSheet } from "@/components/native-form-sheet";
import {
  AndroidDetailHeader,
  EmptyState,
  LegacyHeaderIconButton,
  useAndroidDetailHeaderInset,
} from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { ProfileRows } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import {
  ScheduleFormModal,
  scheduleItemToForm,
  scheduleItemToTranslations,
} from "@/components/schedule-form-modal";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { planActivityActions } from "@/lib/activity-action-plan";
import { addActivityToCalendar } from "@/lib/activity-calendar";
import { eventZoneHint, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { safeBack } from "@/lib/navigation";
import { seedCompanies, seedPeople } from "@/lib/profile-seed";
import {
  type AdminScheduleItem,
  collapseBlankLines,
  fetchAdminSchedule,
  fetchPublicSchedule,
  resolveScheduleText,
  SCHEDULE_FRESH_MS,
  SCHEDULE_POLL_MS,
  type ScheduleAudience,
  type ScheduleInput,
  type ScheduleOwner,
  scheduleLiveStatus,
  scheduleTypeLabel,
  updateScheduleItem,
  upsertScheduleItem,
} from "@/lib/schedule";
import { canManageSchedule, canReadFullSchedule, canScanActivities } from "@/lib/tabs";
import { useCachedApi } from "@/lib/use-cached-api";
import { useRsvpAttending } from "@/lib/use-rsvp-attending";
import { useScheduleNotifications } from "@/lib/use-schedule-notifications";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { colors, motion, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";
import { useParticipantLayout } from "@/theme/layout-participant";

const CONTENT_PADDING = 20;
const OWNER_AVATAR = 36;
const TITLE_PADDING = space.sm;
/** The staff sheet's grabber and title, which scrolled content passes under. */
const SHEET_TITLE_BAND = space.xxxl * 2;
const sectionHeaderStyle = {
  ...type.footnote,
  fontWeight: "600" as const,
  color: colors.secondaryLabel,
  ...noTextShadow,
};

/**
 * One schedule item. As a route it owns its native header; `embedded` (the detail pane of a
 * two-pane Schedule on an expanded window) draws a plain title row instead and has no back.
 */
/** Symbol size and slot width of a native bar action grouped with another, as in the Schedule bar. */
const NATIVE_BAR_ICON_SIZE = 22;
const NATIVE_BAR_GROUP_WIDTH = 50;

export function ScheduleDetailScreen({
  id: idProp,
  embedded = false,
  editSignal = 0,
  onScrollOffset,
  topInset = 0,
}: {
  id?: string;
  embedded?: boolean;
  /** Bumped by the host (the side-column pencil) to open the editor. */
  editSignal?: number;
  /** Embedded: reports the scroll offset so the host can fade in its top band. */
  onScrollOffset?: (offset: number) => void;
  /** Embedded: the host's top band the content starts below. */
  topInset?: number;
}) {
  const params = useLocalSearchParams<{ id: string; title?: string }>();
  const id = idProp ?? params.id;
  // The list that opened this page already showed the title: use it while the item loads.
  const knownTitle = idProp ? undefined : params.title;
  const router = useRouter();
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const insets = useSafeAreaInsets();
  const androidHeaderInset = useAndroidDetailHeaderInset();
  const readable = useParticipantLayout("form");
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
  // The reminder starts as the page's own action and moves into the bar once it scrolls away.
  const dark = useColorScheme() === "dark";
  const [adminItem, setAdminItem] = useState<AdminScheduleItem | null>(null);
  useEffect(() => {
    if (editSignal > 0) setEditing(true);
  }, [editSignal]);
  const [refreshing, setRefreshing] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);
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
  const usesCustomAndroidHeader = process.env.EXPO_OS === "android";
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
  const staffOnly = (staffItem?.audiences ?? []).length === 0;
  const showStaffVisibility = Boolean(staffItem && !staffOnly);
  const showStaffPublishAt = staffItem?.visibility === "hidden" && !staffOnly;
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
  // The glass capsule grows and shrinks with its actions instead of snapping.
  const actionsSize = useSharedValue(actionsWidth);
  useEffect(() => {
    // Glass springs between sizes, but a capsule growing out of nothing smears.
    actionsSize.value =
      actionsSize.value === 0 || actionsWidth === 0
        ? actionsWidth
        : withSpring(actionsWidth, motion.spring);
  }, [actionsSize, actionsWidth]);
  const actionsStyle = useAnimatedStyle(() => ({ width: actionsSize.value }));
  const titleStart = 16 + 44 + 12;
  const titleEnd = 16 + actionsWidth + 12;
  const shownTitle = item?.title ?? knownTitle ?? t("scheduleDetails");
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
    adminItem?.requiresScan && canScanActivities(me?.capabilities ?? [])
      ? adminItem.activityId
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
          icon: "qrcode.viewfinder",
          label: t("scheduleScannerAction"),
          onPress: () =>
            router.push({ pathname: "/activities/[id]", params: { id: String(scanActivityId) } }),
        },
      ];
    return [
      {
        ...base,
        icon: staffItem ? "person.badge.key" : "person.crop.circle",
        label: t(staffItem ? "scheduleStaffAction" : "scheduleContactAction"),
        onPress: () => setStaffOpen(true),
      },
    ];
  });

  return (
    <>
      {embedded ? null : usesCustomAndroidHeader ? (
        <AndroidDetailHeader
          title={item?.title ?? knownTitle ?? t("scheduleDetails")}
          onBack={() => safeBack(router, "/(tabs)/schedule")}
          trailing={
            item && reminderOn !== null ? (
              <GlassView
                colorScheme="auto"
                glassEffectStyle="regular"
                isInteractive
                style={{ borderRadius: radius.full, height: 44, width: 44 }}
              >
                <LegacyHeaderIconButton
                  accessibilityLabel={t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", {
                    name: item.title,
                  })}
                  accessibilityState={{ selected: reminderOn }}
                  icon={reminderOn ? "bell.fill" : "bell"}
                  tintColor={reminderOn ? colors.accent : colors.label}
                  onPress={() => void notifications.toggleEntry(item)}
                />
              </GlassView>
            ) : null
          }
        />
      ) : (
        <Stack.Screen
          options={{
            // No native bar: it moved its items while the card was dragged back, and once it
            // held a title it took the touches of the buttons drawn over it. The screen draws
            // its own back, actions, title and top blur.
            headerShown: false,
          }}
        />
      )}
      {!embedded && !usesCustomAndroidHeader ? (
        <>
          {titleShown ? (
            <TopEdgeBlur height={insets.top + 44 + (usesCustomAndroidHeader ? 8 : space.xxl)} />
          ) : null}
          <FloatingBackButton onPress={() => safeBack(router, "/(tabs)/schedule")} />
          {item && actionsWidth > 0 ? (
            <Animated.View
              style={[
                { height: 44, position: "absolute", right: 16, top: insets.top, zIndex: 10 },
                actionsStyle,
              ]}
            >
              <GlassView
                colorScheme="auto"
                glassEffectStyle="regular"
                isInteractive
                style={{
                  alignItems: "center",
                  borderRadius: radius.full,
                  flex: 1,
                  flexDirection: "row",
                  justifyContent: "flex-end",
                }}
              >
                {barReminder ? (
                  <Animated.View
                    entering={FadeIn.duration(motion.duration.base)}
                    exiting={FadeOut.duration(motion.duration.fast)}
                  >
                    <LegacyHeaderIconButton
                      accessibilityLabel={t(
                        reminderOn ? "scheduleReminderOn" : "scheduleReminderOff",
                        {
                          name: item.title,
                        },
                      )}
                      accessibilityState={{ selected: reminderOn }}
                      icon={reminderOn ? "bell.fill" : "bell"}
                      iconSize={NATIVE_BAR_ICON_SIZE}
                      weight="regular"
                      width={hasEditAction ? NATIVE_BAR_GROUP_WIDTH : 44}
                      tintColor={reminderOn ? colors.accent : colors.label}
                      onPress={() => void notifications.toggleEntry(item)}
                    />
                  </Animated.View>
                ) : null}
                {hasEditAction ? (
                  <LegacyHeaderIconButton
                    accessibilityLabel={t("scheduleEdit")}
                    icon="pencil"
                    iconSize={NATIVE_BAR_ICON_SIZE}
                    weight="regular"
                    width={NATIVE_BAR_GROUP_WIDTH}
                    onPress={() => setEditing(true)}
                  />
                ) : null}
              </GlassView>
            </Animated.View>
          ) : null}
        </>
      ) : null}
      {!embedded && !usesCustomAndroidHeader && titleShown ? (
        <Animated.View
          entering={FadeInDown.duration(motion.duration.base).withInitialValues({
            transform: [{ translateY: space.sm }],
          })}
          exiting={FadeOut.duration(motion.duration.fast)}
          pointerEvents="none"
          style={{
            alignItems: "flex-start",
            height: 44,
            justifyContent: "center",
            left: titleStart,
            position: "absolute",
            right: titleEnd,
            top: insets.top,
            zIndex: 5,
          }}
        >
          <Text
            accessibilityRole="header"
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            ellipsizeMode="tail"
            numberOfLines={1}
            style={{ ...type.body, color: colors.label, fontWeight: "600" }}
          >
            {shownTitle}
          </Text>
        </Animated.View>
      ) : null}
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        {detailItem && !embedded ? <ActivityBackdrop dark={dark} type={detailItem.type} /> : null}
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          onScroll={(event) => {
            const offset = event.nativeEvent.contentOffset.y;
            if (embedded) onScrollOffset?.(offset);
            else {
              // As the large title's own text leaves, not the padding under it.
              if (titleBottom !== null)
                setTitleShown(offset + insets.top + 44 > titleBottom - TITLE_PADDING);
            }
          }}
          scrollEventThrottle={16}
          refreshControl={
            <AppRefreshControl onRefresh={() => void onRefresh()} refreshing={refreshing} />
          }
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: 40,
            // Embedded in the two-pane layout the pane already bounds the column.
            ...(embedded ? { paddingHorizontal: CONTENT_PADDING } : readable.content),
            paddingTop: embedded
              ? topInset + 8
              : usesCustomAndroidHeader
                ? androidHeaderInset
                : insets.top + 44,
          }}
          style={{ flex: 1 }}
        >
          {detailItem && !embedded ? <ActivityHero dark={dark} type={detailItem.type} /> : null}
          <View
            style={{ paddingBottom: TITLE_PADDING, paddingTop: space.xxl * 2 }}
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
              {embedded || usesCustomAndroidHeader ? null : (
                <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.label }]}>
                  {shownTitle}
                </Text>
              )}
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
                retrying={notifications.savingKey !== null}
              />
            ) : null}
          </View>

          {!item ? (
            loading && !data ? (
              <RequestFeedback loading />
            ) : error && !data ? (
              <RequestFeedback error={error} onRetry={() => void load()} />
            ) : (
              <EmptyState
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
                          { color: colors.label, fontVariant: ["tabular-nums"], fontWeight: "700" },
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
                      <Text style={[noTextShadow, type.caption, { color: colors.secondaryLabel }]}>
                        {zoneHint}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {item.location ? (
                  <IconInfoRow
                    icon="mappin.and.ellipse"
                    label={t("scheduleLocation")}
                    title={item.location}
                  />
                ) : null}
              </View>

              <ActivityActions actions={actions} />

              {detailItem?.description ? (
                <View style={{ gap: 10 }}>
                  <Text style={sectionHeaderStyle}>{t("scheduleDescription")}</Text>
                  <MarkdownText>{detailItem.description}</MarkdownText>
                </View>
              ) : null}

              {(detailItem?.speakers ?? []).length > 0 ? (
                <View style={{ gap: space.xs }}>
                  <Text style={sectionHeaderStyle}>{t("scheduleSpeakers")}</Text>
                  <ProfileRows
                    items={(detailItem?.speakers ?? []).map((speaker) => ({
                      key: String(speaker.userId),
                      userId: speaker.userId,
                      name: speaker.name,
                      firstName: speaker.firstName,
                      surname: speaker.surname,
                      uri: speaker.avatarUrl,
                      subtitle:
                        speaker.enterprises.map((company) => company.name).join(" · ") || null,
                      href: `/people/${speaker.userId}`,
                    }))}
                  />
                </View>
              ) : null}

              {companyItems.length > 1 ? (
                <View style={{ gap: space.xs }}>
                  <Text style={sectionHeaderStyle}>{t("scheduleCompanies")}</Text>
                  <ProfileRows kind="sponsor" items={companyItems} />
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
      </View>

      {staffOpen ? (
        <NativeFormSheet
          route="/glass-sheet"
          onClose={() => setStaffOpen(false)}
          content={
            <>
              <ScrollView
                contentContainerStyle={{
                  gap: space.xxl,
                  padding: CONTENT_PADDING,
                  paddingTop: SHEET_TITLE_BAND,
                }}
                contentInsetAdjustmentBehavior="never"
                style={{ flex: 1 }}
              >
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
                          value={scheduleAudienceSummary(staffItem, t)}
                        />
                        {rsvp.count !== null ? (
                          <StatTile
                            icon="checkmark.circle.fill"
                            label={t("scheduleRsvpAttending")}
                            value={String(rsvp.count)}
                          />
                        ) : null}
                        {!staffOnly && adminItem ? (
                          <StatTile
                            icon="qrcode"
                            label={t("scheduleRequiresScanLabel")}
                            value={adminItem.requiresScan ? t("yesLabel") : t("noLabel")}
                          />
                        ) : null}
                        {showStaffVisibility ? (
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
              </ScrollView>
              <TopEdgeBlur height={SHEET_TITLE_BAND + space.lg} />
              <Text
                accessibilityRole="header"
                style={[
                  type.headline,
                  {
                    color: colors.label,
                    left: 0,
                    position: "absolute",
                    right: 0,
                    textAlign: "center",
                    top: space.xxl,
                    zIndex: 6,
                  },
                ]}
              >
                {staffSheetTitle}
              </Text>
            </>
          }
        />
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
          onSubmit={saveEdit}
        />
      ) : null}
    </>
  );
}

function scheduleAudienceSummary(
  item: Pick<AdminScheduleItem, "audiences">,
  t: ReturnType<typeof useLocale>["t"],
): string {
  if (item.audiences.length === 0) return t("scheduleStaffOnlyBadge");
  return item.audiences.map((audience) => scheduleAudienceLabel(audience, t)).join(", ");
}

function scheduleAudienceLabel(
  audience: ScheduleAudience,
  t: ReturnType<typeof useLocale>["t"],
): string {
  switch (audience) {
    case "participant":
      return t("scheduleAudienceParticipant");
    case "sponsor":
      return t("scheduleAudienceSponsor");
    case "mentor":
      return t("scheduleAudienceMentor");
  }
}

function ownerDisplayName(owner: ScheduleOwner): string {
  if (owner.freeTextName) return owner.freeTextName;
  return [owner.name, owner.surname].filter(Boolean).join(" ").trim() || owner.email || "";
}

function DetailTextSection({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={sectionHeaderStyle}>{label}</Text>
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
      <Text style={sectionHeaderStyle}>{title}</Text>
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

/** A fact the icon already names; `label` is what VoiceOver calls it. */
function IconInfoRow({
  icon,
  label,
  title,
}: {
  icon: ComponentProps<typeof SymbolView>["name"];
  label: string;
  title: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${title}`}
      style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}
    >
      <SymbolView accessible={false} name={icon} size={18} tintColor={colors.secondaryLabel} />
      <Text selectable style={[noTextShadow, type.body, { color: colors.label, flex: 1 }]}>
        {title}
      </Text>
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
