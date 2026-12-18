import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { useCallback, useLayoutEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { ManageAnnouncementsView } from "@/components/announcement-manage-view";
import { MenuView } from "@/components/app-menu";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  InfoRow,
  LegacyGlassIconButton,
  ROW_ICON_INSET,
  RowIcon,
  Section,
  Separator,
  ToggleRow,
} from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScheduleReminderSections, useScheduleReminders } from "@/components/reminders-view";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { WashPage } from "@/components/wash-page";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useLiveActivitiesSetting } from "@/lib/live-activities/use-live-activities-setting";
import { useLiveActivityKinds } from "@/lib/live-activities/use-live-activity-kinds";
import { useMeContext } from "@/lib/me-context";
import type { NotificationChannel } from "@/lib/notification-preferences";
import { has } from "@/lib/tabs";
import { useHeaderSearch } from "@/lib/use-header-search";
import { useNotificationPreferences } from "@/lib/use-notification-preferences";
import { colors, space, type } from "@/theme";
import { MIN_TARGET } from "@/theme/tokens";

type Translate = ReturnType<typeof useLocale>["t"];

/** Editable notification categories, in display order (H51). */
export type NotificationCategory =
  | "announcements"
  | "schedule"
  | "queue"
  | "challenge"
  | "queue.staff";

const CATEGORY_ICON: Record<NotificationCategory, SymbolViewProps["name"]> = {
  announcements: "megaphone.fill",
  schedule: "calendar.badge.clock",
  queue: "bell",
  challenge: "flag",
  "queue.staff": "door.left.hand.open",
};

export function isNotificationCategory(value: string): value is NotificationCategory {
  return (
    value === "announcements" ||
    value === "schedule" ||
    value === "queue" ||
    value === "challenge" ||
    value === "queue.staff"
  );
}

export function categoryTitle(category: NotificationCategory, t: Translate): string {
  if (category === "announcements") return t("notificationsAnnouncements");
  if (category === "schedule") return t("notificationsActivityReminders");
  if (category === "queue") return t("queueCalls");
  if (category === "challenge") return t("notificationsChallenges");
  return t("notificationsQueueStaff");
}

function channelLabel(channel: NotificationChannel, t: Translate) {
  const labels: Record<NotificationChannel, string> = {
    in_app: t("notificationsInApp"),
    email: t("emailLabel"),
    push: t("notificationsPush"),
  };
  return labels[channel];
}

/** Judges and queue staff receive the opt-in "teams entering rooms" alert. */
function canReceiveQueueStaffAlerts(capabilities: string[]) {
  return (
    has(capabilities, CAPABILITIES.QUEUE_OPERATE) ||
    has(capabilities, CAPABILITIES.QUEUE_ADMIN) ||
    has(capabilities, CAPABILITIES.JUDGE_PANEL)
  );
}

/** Queue staff alerts are push-only and queue calls only let you pick email; the rest offer every channel. */
function categoryChannels(category: NotificationCategory, channels: NotificationChannel[]) {
  if (category === "queue.staff") return channels.filter((channel) => channel === "push");
  if (category === "queue") return channels.filter((channel) => channel === "email");
  return channels;
}

function NavigationRow({
  label,
  value,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  icon: SymbolViewProps["name"];
  onPress?: () => void;
}) {
  if (!onPress) return <InfoRow icon={icon} label={label} value={value} />;
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityRole="button"
      onPress={onPress}
    >
      <InfoRow accessoryIcon="chevron.right" icon={icon} label={label} value={value} />
    </PressableFeedback>
  );
}

/** What a type sends, said only where its name leaves it unclear (H51). */
const CATEGORY_HINT: Partial<Record<NotificationCategory, MessageKey>> = {
  queue: "notificationsQueueCallsHint",
  challenge: "notificationsChallengesHint",
  "queue.staff": "notificationsQueueStaffHint",
};

function channelShort(channel: NotificationChannel, t: Translate) {
  if (channel === "in_app") return t("notificationsInAppShort");
  if (channel === "email") return t("emailLabel");
  return t("notificationsPushShort");
}

/**
 * One notification type: its name (and what it sends, where unclear) and, at the end, its
 * channels as a native multi-select menu whose label lists those on (H51). Activity reminders
 * also open their own page from the name side, as the reminder rows do.
 */
function CategoryRow({
  category,
  channels,
  detail,
  onOpen,
}: {
  category: NotificationCategory;
  channels: NotificationChannel[];
  detail?: string;
  onOpen?: () => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const preferences = useNotificationPreferences();
  const title = categoryTitle(category, t);
  const hintKey = CATEGORY_HINT[category];
  const on = channels.filter((channel) => preferences.enabledFor(category, channel));
  const summary = on.length
    ? on.map((channel) => channelShort(channel, t)).join(", ")
    : t("alertsOff");
  const saving = channels.some((channel) => preferences.savingKey === `${category}:${channel}`);
  const items = channels.map((channel) => ({
    id: channel,
    title: channelLabel(channel, t),
    state: (preferences.enabledFor(category, channel) ? "on" : "off") as "on" | "off",
    attributes: {
      disabled: channel === "email" && preferences.emailLockedFor(category),
    },
  }));
  const name = (
    <View style={{ flex: 1, gap: space.xxs, minWidth: 0 }}>
      <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
        <Text style={{ ...type.body, color: ink.label, flexShrink: 1 }}>{title}</Text>
        {onOpen ? (
          <SymbolView
            accessible={false}
            name="chevron.right"
            size={12}
            weight="semibold"
            tintColor={ink.tertiaryLabel}
          />
        ) : null}
      </View>
      {hintKey || detail ? (
        <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
          {[detail, hintKey ? t(hintKey) : null].filter(Boolean).join(". ")}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 56,
        paddingLeft: space.lg,
        paddingVertical: space.row,
      }}
    >
      <RowIcon name={CATEGORY_ICON[category]} />
      {onOpen ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={detail ? `${title}, ${detail}` : title}
          onPress={onOpen}
          style={{ flex: 1, minWidth: 0 }}
        >
          {name}
        </PressableFeedback>
      ) : (
        name
      )}
      <MenuView
        actions={
          category === "queue"
            ? [
                {
                  id: "rule",
                  title: t("notificationsMandatoryHint"),
                  displayInline: true,
                  subactions: items,
                },
              ]
            : items
        }
        onPressAction={({ nativeEvent }) => {
          const channel = channels.find((item) => item === nativeEvent.event);
          if (!channel || saving) return;
          void preferences.toggle(category, channel, !preferences.enabledFor(category, channel));
        }}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${summary}`}
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: space.xxs,
            maxWidth: 160,
            minHeight: MIN_TARGET,
            paddingHorizontal: space.lg,
          }}
        >
          {saving ? (
            <ActivityIndicator size="small" />
          ) : (
            <>
              <Text
                numberOfLines={1}
                style={{ ...type.subhead, color: ink.secondaryLabel, flexShrink: 1 }}
              >
                {summary}
              </Text>
              <SymbolView
                accessible={false}
                name="chevron.up.chevron.down"
                size={12}
                weight="semibold"
                tintColor={ink.secondaryLabel}
              />
            </>
          )}
        </View>
      </MenuView>
    </View>
  );
}

/**
 * H51/H59: Account → Notifications. One row per notification type with its
 * current state, the mandatory queue calls, and (ANNOUNCEMENTS_MANAGE) the
 * entry point for sending announcements.
 */
export function NotificationSettingsScreen() {
  const { t } = useLocale();
  const router = useRouter();
  const { me } = useMeContext();
  const preferences = useNotificationPreferences();
  const reminders = useScheduleReminders();
  const liveActivities = useLiveActivitiesSetting();
  // The per-kind screen only while this device shows Live Activities at
  // all: with the master switch off nothing appears here, so it would be inert.
  const liveActivityKinds = useLiveActivityKinds(
    liveActivities.available && liveActivities.enabled,
  );
  const kindsActive = liveActivities.available && liveActivities.enabled;
  const reloadKinds = liveActivityKinds.load;
  // Back from the per-kind screen: refresh its "n of m on" summary.
  useFocusEffect(
    useCallback(() => {
      if (kindsActive) void reloadKinds();
    }, [kindsActive, reloadKinds]),
  );
  const kindsOn = liveActivityKinds.kinds.filter((item) => item.enabled).length;
  const [refreshing, setRefreshing] = useState(false);
  const capabilities = me?.capabilities ?? [];
  const categories: NotificationCategory[] = [
    "announcements",
    "schedule",
    "queue",
    "challenge",
    ...(canReceiveQueueStaffAlerts(capabilities) ? (["queue.staff"] as const) : []),
  ];
  const canManageAnnouncements = has(capabilities, CAPABILITIES.ANNOUNCEMENTS_MANAGE);

  function reminderSummary() {
    if (!reminders.notifications.ready) return undefined;
    const now = Date.now();
    const active = reminders.items.filter(
      (item) => Date.parse(item.endsAt) > now && reminders.notifications.isEntrySubscribed(item),
    ).length;
    return active > 0 ? t("alertsActiveCount", { count: String(active) }) : undefined;
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([preferences.load(), reminders.reload(), liveActivityKinds.load()]);
    } finally {
      setRefreshing(false);
    }
  }

  // H51: drawn as the onboarding's notifications step, on its deadline wash.
  return (
    <WashPage
      wash="deadline"
      symbol="bell"
      title={t("alertsNotifications")}
      refreshControl={
        <AppRefreshControl
          refreshing={refreshing}
          tintColor={String(colors.onBackdropSecondary)}
          onRefresh={() => void onRefresh()}
        />
      }
    >
      {liveActivities.error ? (
        <RequestFeedback error={liveActivities.error} onRetry={liveActivities.retry} />
      ) : null}
      <StaleDataBanner updatedAt={preferences.staleSince} />
      {preferences.prefs && preferences.error ? (
        <RequestFeedback error={preferences.error} onRetry={() => void preferences.load()} />
      ) : null}
      {preferences.actionError ? (
        <RequestFeedback error={preferences.actionError} onRetry={preferences.retry} />
      ) : null}
      {!preferences.prefs ? (
        <RequestFeedback
          loading={preferences.loading}
          error={preferences.error}
          onRetry={() => void preferences.load()}
        />
      ) : (
        <>
          <Section title={t("alertsTypes")}>
            {categories.map((category, index) => (
              <View key={category}>
                {index > 0 ? <Separator inset={ROW_ICON_INSET} /> : null}
                <CategoryRow
                  category={category}
                  channels={categoryChannels(category, preferences.channels)}
                  detail={category === "schedule" ? reminderSummary() : undefined}
                  onOpen={
                    category === "schedule"
                      ? () =>
                          router.push({
                            pathname: "/others/notification-settings/[category]",
                            params: { category },
                          })
                      : undefined
                  }
                />
              </View>
            ))}
          </Section>

          {liveActivityKinds.error ? (
            <RequestFeedback
              error={liveActivityKinds.error}
              onRetry={() => void liveActivityKinds.load()}
            />
          ) : null}
          {liveActivities.available ? (
            <Section>
              <ToggleRow
                label={t(liveActivities.platform === "android" ? "liveUpdates" : "liveActivities")}
                detail={
                  liveActivityKinds.kinds.length > 0
                    ? t("alertsKindCount", {
                        count: String(kindsOn),
                        total: String(liveActivityKinds.kinds.length),
                      })
                    : undefined
                }
                busy={liveActivities.busy}
                value={liveActivities.enabled}
                onChange={(enabled) => void liveActivities.toggle(enabled)}
                onPress={
                  liveActivityKinds.kinds.length > 0
                    ? () => router.push("/others/notification-settings/live-activities")
                    : undefined
                }
              />
            </Section>
          ) : null}

          {canManageAnnouncements ? (
            <Section title={t("alertsSend")}>
              <NavigationRow
                label={t("notificationsAnnouncements")}
                value=""
                icon="megaphone.fill"
                onPress={() => router.push("/others/announcements")}
              />
            </Section>
          ) : null}
        </>
      )}
    </WashPage>
  );
}

/**
 * H51/H59: activity reminders, opened from their row on Notifications (whose menu holds their
 * channels): a bulk switch per activity type, and a header search to find one activity.
 */
export function NotificationCategoryScreen() {
  const { t } = useLocale();
  const reminders = useScheduleReminders();
  const query = useHeaderSearch(t("scheduleSearchPlaceholder"));
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await reminders.reload();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <WashPage
      wash="deadline"
      symbol="calendar.badge.clock"
      title={t("notificationsActivityReminders")}
      refreshControl={
        <AppRefreshControl
          refreshing={refreshing}
          tintColor={String(colors.onBackdropSecondary)}
          onRefresh={() => void onRefresh()}
        />
      }
    >
      <ScheduleReminderSections reminders={reminders} query={query} />
    </WashPage>
  );
}

/** H50: announcement management, reached from Account → Notifications → Send. */
export function AnnouncementsManageScreen() {
  const { t } = useLocale();
  const navigation = useNavigation();
  const [formOpen, setFormOpen] = useState<"create" | number | null>(null);
  const glassAvailable = isRealLiquidGlassAvailable();

  useLayoutEffect(() => {
    if (glassAvailable) return;
    navigation.setOptions({
      headerRight: () => (
        <LegacyGlassIconButton
          icon="plus"
          accessibilityLabel={t("announcementAdd")}
          onPress={() => setFormOpen("create")}
        />
      ),
    });
  }, [glassAvailable, navigation, t]);

  return (
    <>
      {glassAvailable ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="plus"
            accessibilityLabel={t("announcementAdd")}
            onPress={() => setFormOpen("create")}
          />
        </Stack.Toolbar>
      ) : null}
      <ManageAnnouncementsView
        tabSwitcher={null}
        androidTopInset={0}
        formOpen={formOpen}
        onFormOpenChange={setFormOpen}
      />
    </>
  );
}
