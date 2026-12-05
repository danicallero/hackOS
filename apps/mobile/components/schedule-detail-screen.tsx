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
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { AvatarRow } from "@/components/avatar-row";
import { FloatingBackButton } from "@/components/floating-back-button";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  AndroidDetailHeader,
  EmptyState,
  LegacyHeaderIconButton,
  useAndroidDetailHeaderInset,
} from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { RequestFeedback } from "@/components/RequestFeedback";
import {
  ScheduleFormModal,
  scheduleItemToForm,
  scheduleItemToTranslations,
} from "@/components/schedule-form-modal";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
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
  scheduleDurationLabel,
  scheduleTypeLabel,
  updateScheduleItem,
  upsertScheduleItem,
} from "@/lib/schedule";
import { canManageSchedule, canReadFullSchedule } from "@/lib/tabs";
import { useCachedApi } from "@/lib/use-cached-api";
import { itemCategory, useScheduleNotifications } from "@/lib/use-schedule-notifications";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";
import { useParticipantLayout } from "@/theme/layout-participant";

const CONTENT_PADDING = 20;
const OWNER_AVATAR = 36;
const sectionHeaderStyle = {
  color: colors.secondaryLabel,
  fontSize: type.footnote.fontSize,
  fontWeight: "600" as const,
  ...noTextShadow,
  textTransform: "uppercase" as const,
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
  const gutter = embedded ? CONTENT_PADDING : readable.gutter;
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
  const [adminItem, setAdminItem] = useState<AdminScheduleItem | null>(null);
  useEffect(() => {
    if (editSignal > 0) setEditing(true);
  }, [editSignal]);
  const [refreshing, setRefreshing] = useState(false);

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
  const actionsWidth =
    (reminderOn !== null ? (hasEditAction ? NATIVE_BAR_GROUP_WIDTH : 44) : 0) +
    (hasEditAction ? NATIVE_BAR_GROUP_WIDTH : 0);
  const titleStart = 16 + 44 + 12;
  const titleEnd = 16 + actionsWidth + 12;
  const shownTitle = item?.title ?? knownTitle ?? t("scheduleDetails");
  const time =
    startsAt && endsAt
      ? `${formatEventTime(startsAt, language, clock, eventZone)} – ${formatEventTime(endsAt, language, clock, eventZone)}${zoneHint ? ` ${zoneHint}` : ""}`
      : null;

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
          {titleShown ? <TopEdgeBlur height={insets.top + 44 + 8} /> : null}
          <FloatingBackButton onPress={() => safeBack(router, "/(tabs)/schedule")} />
          {item && (reminderOn !== null || (canManage && glassAvailable)) ? (
            <GlassView
              colorScheme="auto"
              glassEffectStyle="regular"
              isInteractive
              style={{
                alignItems: "center",
                borderRadius: radius.full,
                flexDirection: "row",
                height: 44,
                position: "absolute",
                right: 16,
                top: insets.top,
                zIndex: 10,
              }}
            >
              {reminderOn !== null ? (
                <LegacyHeaderIconButton
                  accessibilityLabel={t(reminderOn ? "scheduleReminderOn" : "scheduleReminderOff", {
                    name: item.title,
                  })}
                  accessibilityState={{ selected: reminderOn }}
                  icon={reminderOn ? "bell.fill" : "bell"}
                  iconSize={NATIVE_BAR_ICON_SIZE}
                  weight="regular"
                  width={canManage && glassAvailable ? NATIVE_BAR_GROUP_WIDTH : 44}
                  tintColor={reminderOn ? colors.accent : colors.label}
                  onPress={() => {
                    if (notifications.savingKey !== itemCategory(item.id))
                      void notifications.toggleEntry(item);
                  }}
                />
              ) : null}
              {canManage && glassAvailable ? (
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
          ) : null}
        </>
      ) : null}
      {!embedded && !usesCustomAndroidHeader && titleShown ? (
        <Animated.View
          entering={FadeIn.duration(150)}
          pointerEvents="none"
          style={{
            alignItems: "center",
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
            style={{ ...type.body, color: colors.label, fontWeight: "600", textAlign: "center" }}
          >
            {shownTitle}
          </Text>
        </Animated.View>
      ) : null}
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={(event) => {
          const offset = event.nativeEvent.contentOffset.y;
          if (embedded) onScrollOffset?.(offset);
          else if (titleBottom !== null) setTitleShown(offset + insets.top + 44 > titleBottom);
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
        style={{ backgroundColor: colors.background, flex: 1 }}
      >
        {!embedded && !usesCustomAndroidHeader ? (
          <Text
            accessibilityRole="header"
            onLayout={(event) =>
              setTitleBottom(event.nativeEvent.layout.y + event.nativeEvent.layout.height)
            }
            style={{
              ...type.largeTitle,
              color: colors.label,
              fontWeight: "700",
              paddingBottom: 20,
              paddingTop: 12,
            }}
          >
            {shownTitle}
          </Text>
        ) : null}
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
            {detailItem?.description ? (
              <View style={{ gap: 10 }}>
                <Text style={sectionHeaderStyle}>{t("scheduleDescription")}</Text>
                <Text
                  selectable
                  style={[
                    noTextShadow,
                    { color: colors.label, fontSize: type.callout.fontSize, lineHeight: 24 },
                  ]}
                >
                  {collapseBlankLines(detailItem.description)}
                </Text>
              </View>
            ) : null}

            {(detailItem?.speakers ?? []).length > 0 ? (
              <View style={{ gap: 10 }}>
                <Text style={sectionHeaderStyle}>{t("scheduleSpeakers")}</Text>
                <View>
                  <AvatarRow
                    bleed={gutter}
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
              </View>
            ) : null}

            {(detailItem?.enterprises ?? []).length > 0 ? (
              <View style={{ gap: 10 }}>
                <Text style={sectionHeaderStyle}>{t("scheduleCompanies")}</Text>
                <View>
                  <AvatarRow
                    bleed={gutter}
                    kind="sponsor"
                    items={(detailItem?.enterprises ?? []).map((company) => ({
                      key: String(company.id),
                      name: company.name,
                      uri: company.logoUrl,
                      href: `/companies/${company.id}`,
                    }))}
                  />
                </View>
              </View>
            ) : null}

            <DetailCard title={t("scheduleInformation")}>
              {date ? (
                <IconInfoRow
                  icon="calendar"
                  label={t("scheduleDate")}
                  title={date}
                  detail={[time, scheduleDurationLabel(item, t)].filter(Boolean).join(" · ")}
                />
              ) : null}
              <IconInfoRow
                icon="tag"
                label={t("scheduleType")}
                title={scheduleTypeLabel(item.type, t)}
              />
              {item.location ? (
                <IconInfoRow
                  icon="mappin.and.ellipse"
                  label={t("scheduleLocation")}
                  title={item.location}
                />
              ) : null}
            </DetailCard>

            {staffItem ? (
              <>
                <View>
                  <DetailCard title={t("scheduleStaffInformation")}>
                    <PlainInfoRow
                      label={t("scheduleFilterAudience")}
                      value={scheduleAudienceSummary(staffItem, t)}
                    />
                    {!staffOnly && adminItem ? (
                      <PlainInfoRow
                        label={t("scheduleRequiresScanLabel")}
                        value={adminItem.requiresScan ? t("yesLabel") : t("noLabel")}
                      />
                    ) : null}
                    {showStaffVisibility ? (
                      <PlainInfoRow
                        label={t("scheduleVisibilityLabel")}
                        value={staffItem.visibility === "shown" ? t("yesLabel") : t("noLabel")}
                      />
                    ) : null}
                    {showStaffPublishAt ? (
                      <PlainInfoRow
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
                  </DetailCard>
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
          </View>
        )}
      </ScrollView>

      {!embedded && canManage && item && !glassAvailable ? (
        <GlassView
          glassEffectStyle="regular"
          isInteractive
          style={{
            borderRadius: radius.full,
            bottom: Math.max(16, insets.bottom),
            height: 52,
            position: "absolute",
            right: 16,
            width: 52,
          }}
        >
          <Pressable
            accessibilityLabel={t("scheduleEdit")}
            accessibilityRole="button"
            onPress={() => setEditing(true)}
            style={{ alignItems: "center", flex: 1, justifyContent: "center" }}
          >
            <SymbolView name="pencil" tintColor={colors.accent} size={20} weight="semibold" />
          </Pressable>
        </GlassView>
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
          backgroundColor: colors.surface,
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
  detail,
}: {
  icon: ComponentProps<typeof SymbolView>["name"];
  label: string;
  title: string;
  detail?: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={[label, title, detail].filter(Boolean).join(", ")}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <View style={{ alignItems: "center", width: OWNER_AVATAR }}>
        <SymbolView accessible={false} name={icon} size={20} tintColor={colors.accent} />
      </View>
      <View style={{ flex: 1, gap: space.hair }}>
        <Text selectable style={[noTextShadow, { ...type.body, color: colors.label }]}>
          {title}
        </Text>
        {detail ? (
          <Text
            selectable
            style={[noTextShadow, { ...type.compact, color: colors.secondaryLabel }]}
          >
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** H59: a coordinator, with their photo, or a silhouette for a name that has no account. */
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
      {owner.userId !== null ? (
        <PersonAvatar
          size={OWNER_AVATAR}
          userId={owner.userId}
          name={name}
          uri={`/api/users/${owner.userId}/photo`}
        />
      ) : (
        <View
          style={{
            alignItems: "center",
            backgroundColor: colors.hover,
            borderRadius: radius.full,
            height: OWNER_AVATAR,
            justifyContent: "center",
            width: OWNER_AVATAR,
          }}
        >
          <SymbolView
            accessible={false}
            name="person.fill"
            size={20}
            tintColor={colors.secondaryLabel}
          />
        </View>
      )}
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

/** Label/value row inside a DetailCard. */
function PlainInfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        justifyContent: "space-between",
        paddingVertical: space.md,
      }}
    >
      <Text
        selectable
        style={[noTextShadow, { color: colors.secondaryLabel, fontSize: type.callout.fontSize }]}
      >
        {label}
      </Text>
      <Text
        selectable
        style={[
          noTextShadow,
          {
            color: colors.label,
            flexShrink: 1,
            fontSize: type.callout.fontSize,
            textAlign: "right",
          },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}
