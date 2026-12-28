import { scheduleTypeMeta } from "@hackos/shared/display-labels";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { AppSwitch, EmptyState, Section, Separator, ToggleRow } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { WashPage } from "@/components/wash-page";
import { activityKindSymbol } from "@/lib/activity-kind-symbol";
import { eventDayKey, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import {
  fetchPublicSchedule,
  resolveScheduleText,
  type ScheduleItem,
  scheduleTypeLabel,
} from "@/lib/schedule";
import { timeColumnWidth } from "@/lib/time-column";
import { useCachedApi } from "@/lib/use-cached-api";
import { matchesQuery } from "@/lib/use-header-search";
import { usePressOnce } from "@/lib/use-press-once";
import {
  itemCategory,
  kindCategory,
  useScheduleNotifications,
} from "@/lib/use-schedule-notifications";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { isAccessibilityTextSize, type } from "@/theme";
import { rowShare } from "@/theme/row-share";

const MIN_TIME_WIDTH = 50;

function useReminderRowLayout() {
  const { fontScale } = useWindowDimensions();
  const stacked = isAccessibilityTextSize(fontScale);
  const timeWidth = timeColumnWidth(type.subhead.fontSize, fontScale, MIN_TIME_WIDTH);
  return { stacked, timeWidth, separatorInset: stacked ? 16 : 16 + timeWidth + 12 };
}

/** H59: shares the Schedule tab's cache, so toggles propagate to both. */
export function useScheduleReminders() {
  const { language } = useLocale();
  const { data, loading, error, staleSince, load } = useCachedApi("schedule", fetchPublicSchedule);
  useStreamRefresh(() => void load(), { publicContent: true });
  const items = useMemo(
    () =>
      (data ?? [])
        .map((item) => ({ ...item, ...resolveScheduleText(item, language) }))
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
    [data, language],
  );
  const notifications = useScheduleNotifications(items);
  const kinds = useMemo(
    () =>
      [
        ...new Set(items.map((item) => item.type).filter((type): type is string => Boolean(type))),
      ].sort((a, b) => a.localeCompare(b, language)),
    [items, language],
  );

  useEffect(() => {
    void load();
    void notifications.load();
  }, [load, notifications.load]);

  const reload = useCallback(async () => {
    await Promise.all([load(), notifications.load()]);
  }, [load, notifications.load]);

  return { items, kinds, notifications, loading, error, staleSince, reload };
}

/** H59 */
export function ScheduleReminderSections({
  reminders,
  query = "",
}: {
  reminders: ReturnType<typeof useScheduleReminders>;
  query?: string;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { separatorInset } = useReminderRowLayout();
  const { items, kinds, notifications, loading, error, staleSince, reload } = reminders;

  const ready = notifications.ready && items.length > 0;
  const searching = query.trim().length > 0;

  if (!ready) {
    if (notifications.error)
      return <RequestFeedback error={notifications.error} onRetry={notifications.retry} />;
    if (error && !loading) return <RequestFeedback error={error} onRetry={() => void reload()} />;
    if (loading || !notifications.ready) return <RequestFeedback loading />;
    return <EmptyState icon="calendar" art="schedule" title={t("scheduleEmptyTitle")} />;
  }

  const matches = searching
    ? items.filter((item) =>
        matchesQuery(
          query,
          item.title,
          item.location,
          item.type ? scheduleTypeLabel(item.type, t) : null,
        ),
      )
    : [];

  return (
    <>
      <StaleDataBanner updatedAt={staleSince} />
      {error ? <RequestFeedback error={error} onRetry={() => void reload()} /> : null}
      {notifications.error ? (
        <RequestFeedback error={notifications.error} onRetry={notifications.retry} />
      ) : null}

      {searching ? (
        matches.length === 0 ? (
          <NoResultsState />
        ) : (
          <Section>
            {matches.map((item, index) => (
              <View key={item.id}>
                {index > 0 ? <Separator inset={separatorInset} /> : null}
                <ReminderRow
                  item={item}
                  showDay
                  subscribed={notifications.isEntrySubscribed(item)}
                  busy={notifications.savingKey === itemCategory(item.id)}
                  onToggle={() => void notifications.toggleEntry(item)}
                />
              </View>
            ))}
          </Section>
        )
      ) : kinds.length > 0 ? (
        <Section title={t("alertsByKind")}>
          {kinds.map((kind, index) => {
            const kindItems = items.filter((item) => item.type === kind);
            const notifiedCount = kindItems.filter(notifications.isEntrySubscribed).length;
            return (
              <View key={kind}>
                {index > 0 ? <Separator /> : null}
                <ToggleRow
                  label={scheduleTypeLabel(kind, t)}
                  detail={t("alertsKindCount", {
                    count: String(notifiedCount),
                    total: String(kindItems.length),
                  })}
                  busy={notifications.savingKey === kindCategory(kind)}
                  value={notifications.categoryState(kind) !== "off"}
                  onChange={(next) => void notifications.toggleCategory(kind, next)}
                  onPress={() =>
                    router.push({ pathname: "/others/reminders/[kind]", params: { kind } })
                  }
                />
              </View>
            );
          })}
        </Section>
      ) : null}
    </>
  );
}

/** H59 */
export function ReminderPickerScreen({ kind }: { kind: string }) {
  const { t, language } = useLocale();
  const { items, notifications, loading, error, staleSince, reload } = useScheduleReminders();
  const [query, setQuery] = useState("");
  const { separatorInset } = useReminderRowLayout();
  const visible = items.filter(
    (item) => item.type === kind && matchesQuery(query, item.title, item.location),
  );
  const eventZone = useEventTimeZone();
  const days = useMemo(() => {
    const groups = new Map<string, ScheduleItem[]>();
    for (const item of visible) {
      const key = eventDayKey(item.startsAt, eventZone);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].map(([key, dayItems]) => ({
      key,
      title: formatEventTime(
        dayItems[0].startsAt,
        language,
        { weekday: "long", month: "long", day: "numeric" },
        eventZone,
      ),
      items: dayItems,
    }));
  }, [visible, language, eventZone]);

  return (
    <WashPage
      wash={kind}
      symbol={activityKindSymbol(kind)}
      title={scheduleTypeLabel(kind, t)}
      search={{
        label: t("scheduleSearch"),
        placeholder: t("scheduleSearchPlaceholder"),
        query,
        onChange: setQuery,
      }}
    >
      <StaleDataBanner updatedAt={staleSince} />
      {error && items.length > 0 ? (
        <RequestFeedback error={error} onRetry={() => void reload()} />
      ) : null}
      {notifications.error ? (
        <RequestFeedback error={notifications.error} onRetry={notifications.retry} />
      ) : null}
      {!notifications.ready && notifications.error ? null : !notifications.ready ||
        (items.length === 0 && (loading || error)) ? (
        <RequestFeedback
          loading={loading || !notifications.ready}
          error={error}
          onRetry={() => void reload()}
        />
      ) : days.length === 0 ? (
        query.trim() ? (
          <NoResultsState />
        ) : (
          <EmptyState icon="calendar" art="schedule" title={t("remindersNoActivities")} />
        )
      ) : (
        days.map((day) => (
          <Section key={day.key} title={day.title}>
            {day.items.map((item, index) => (
              <View key={item.id}>
                {index > 0 ? <Separator inset={separatorInset} /> : null}
                <ReminderRow
                  item={item}
                  subscribed={notifications.isEntrySubscribed(item)}
                  busy={notifications.savingKey === itemCategory(item.id)}
                  onToggle={() => void notifications.toggleEntry(item)}
                />
              </View>
            ))}
          </Section>
        ))
      )}
    </WashPage>
  );
}

function ReminderRow({
  item,
  subscribed,
  busy,
  showDay = false,
  onToggle,
}: {
  item: ScheduleItem;
  subscribed: boolean;
  busy: boolean;
  showDay?: boolean;
  onToggle: () => void;
}) {
  const { t, language } = useLocale();
  const ink = useInk();
  const { stacked, timeWidth } = useReminderRowLayout();
  const router = useRouter();
  const beginNavigation = usePressOnce();
  const startsAt = new Date(item.startsAt);
  useEventTimeZone();
  const time = formatEventTime(startsAt, language, { hour: "2-digit", minute: "2-digit" });
  const day = formatEventTime(startsAt, language, { weekday: "short" });
  const meta = [scheduleTypeMeta(item.type, t), item.location].filter(Boolean).join(", ");

  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: 12,
        minHeight: 58,
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
    >
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={[item.title, showDay ? day : null, time].filter(Boolean).join(", ")}
        onPress={() => {
          if (!beginNavigation()) return;
          router.push({
            pathname: "/schedule/[id]",
            params: { id: String(item.id), title: item.title },
          });
        }}
        style={{
          alignItems: stacked ? "flex-start" : "center",
          flex: 1,
          flexDirection: stacked ? "column" : "row",
          gap: stacked ? 2 : 12,
        }}
      >
        <View style={{ width: stacked ? undefined : timeWidth }}>
          <Text
            numberOfLines={1}
            style={{
              color: subscribed ? ink.label : ink.secondaryLabel,
              fontSize: type.subhead.fontSize,
              fontVariant: ["tabular-nums"],
              fontWeight: "600",
            }}
          >
            {time}
          </Text>
          {showDay ? (
            <Text
              numberOfLines={1}
              style={{
                color: ink.secondaryLabel,
                fontSize: type.caption.fontSize,
                textTransform: "capitalize",
              }}
            >
              {day}
            </Text>
          ) : null}
        </View>
        <View style={{ ...rowShare(!stacked), gap: 2 }}>
          <Text
            numberOfLines={stacked ? undefined : 2}
            style={{ color: ink.label, fontSize: type.callout.fontSize }}
          >
            {item.title}
          </Text>
          {meta ? (
            <Text
              numberOfLines={stacked ? undefined : 1}
              style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}
            >
              {meta}
            </Text>
          ) : null}
        </View>
      </PressableFeedback>
      <AppSwitch
        accessibilityLabel={
          subscribed
            ? t("scheduleReminderOn", { name: item.title })
            : t("scheduleReminderOff", { name: item.title })
        }
        disabled={busy}
        onValueChange={onToggle}
        value={subscribed}
      />
    </View>
  );
}
