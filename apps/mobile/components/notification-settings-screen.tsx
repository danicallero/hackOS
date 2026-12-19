import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { useCallback, useLayoutEffect, useState } from "react";
import { View } from "react-native";
import { ManageAnnouncementsView } from "@/components/announcement-manage-view";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { ChannelMenu } from "@/components/channel-menu";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  InfoRow,
  LegacyGlassIconButton,
  MenuRow,
  Section,
  Separator,
  ToggleRow,
} from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScheduleReminderSections, useScheduleReminders } from "@/components/reminders-view";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { WashPage } from "@/components/wash-page";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useLiveActivitiesSetting } from "@/lib/live-activities/use-live-activities-setting";
import { useLiveActivityKinds } from "@/lib/live-activities/use-live-activity-kinds";
import { useMeContext } from "@/lib/me-context";
import type { NotificationChannel } from "@/lib/notification-preferences";
import { has } from "@/lib/tabs";
import { useHeaderSearch } from "@/lib/use-header-search";
import { useNotificationPreferences } from "@/lib/use-notification-preferences";
import { colors } from "@/theme";

type Translate = ReturnType<typeof useLocale>["t"];

/** Editable notification categories, in display order (H51). */
export type NotificationCategory =
  | "announcements"
  | "schedule"
  | "queue"
  | "challenge"
  | "queue.staff";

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
  value = "",
  onPress,
}: {
  label: string;
  value?: string;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
    >
      <InfoRow accessoryIcon="chevron.right" label={label} value={value} />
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
  label,
}: {
  category: NotificationCategory;
  channels: NotificationChannel[];
  /** In place of the type's name, on the type's own page. */
  label?: string;
}) {
  const { t } = useLocale();
  const preferences = useNotificationPreferences();
  const title = label ?? categoryTitle(category, t);
  const hintKey = CATEGORY_HINT[category];
  const on = channels.filter((channel) => preferences.enabledFor(category, channel));
  const summary = on.length
    ? on.map((channel) => channelShort(channel, t)).join(", ")
    : t("alertsOff");
  const [only] = channels;
  // One channel to choose is a switch: a menu with Off and a single choice reads as a puzzle.
  if (only && channels.length === 1) {
    const locked = only === "email" && preferences.emailLockedFor(category);
    return (
      <ToggleRow
        label={category === "queue" && !label ? t("notificationsQueueByEmail") : title}
        detail={locked ? t("notificationsMandatoryHint") : hintKey ? t(hintKey) : undefined}
        value={preferences.enabledFor(category, only)}
        disabled={locked}
        onChange={(value) => void preferences.toggle(category, only, value)}
      />
    );
  }
  return (
    <MenuRow
      label={title}
      detail={hintKey ? t(hintKey) : undefined}
      value={summary}
      accessibilityLabel={`${title}, ${summary}`}
      menu={(trigger) => (
        <ChannelMenu
          items={channels.map((channel) => ({
            id: channel,
            label: channelLabel(channel, t),
            selected: preferences.enabledFor(category, channel),
            disabled: channel === "email" && preferences.emailLockedFor(category),
          }))}
          offLabel={t("alertsOff")}
          onToggle={(id) => {
            const channel = channels.find((item) => item === id);
            if (!channel) return;
            void preferences.toggle(category, channel, !preferences.enabledFor(category, channel));
          }}
          onOff={() =>
            void preferences.setChannels(
              category,
              on
                .filter((channel) => !(channel === "email" && preferences.emailLockedFor(category)))
                .map((channel) => ({ channel, enabled: false })),
            )
          }
        >
          {trigger}
        </ChannelMenu>
      )}
    />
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
  // Grouped by what they are about, so a long list reads in two short ones (H51).
  const groups: Array<{ title: string; categories: NotificationCategory[] }> = [
    {
      title: t("alertsSectionEvent"),
      categories: ["announcements", "schedule", "challenge"],
    },
    {
      title: t("projectJudging"),
      categories: [
        "queue",
        ...(canReceiveQueueStaffAlerts(capabilities) ? (["queue.staff"] as const) : []),
      ],
    },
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
          {groups.map((group) =>
            group.categories.length ? (
              <Section key={group.title} title={group.title}>
                {group.categories.map((category, index) => (
                  <View key={category}>
                    {index > 0 ? <Separator /> : null}
                    {category === "schedule" ? (
                      // Its channels and its activities are on its own page (H59).
                      <NavigationRow
                        label={categoryTitle(category, t)}
                        value={reminderSummary()}
                        onPress={() =>
                          router.push({
                            pathname: "/others/notification-settings/[category]",
                            params: { category },
                          })
                        }
                      />
                    ) : (
                      <CategoryRow
                        category={category}
                        channels={categoryChannels(category, preferences.channels)}
                      />
                    )}
                  </View>
                ))}
              </Section>
            ) : null,
          )}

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
  const preferences = useNotificationPreferences();
  const reminders = useScheduleReminders();
  const query = useHeaderSearch(t("scheduleSearchPlaceholder"));
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([reminders.reload(), preferences.load()]);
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
      {preferences.prefs && !query ? (
        <Section>
          <CategoryRow
            category="schedule"
            channels={preferences.channels}
            label={t("alertsSendTo")}
          />
        </Section>
      ) : null}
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
