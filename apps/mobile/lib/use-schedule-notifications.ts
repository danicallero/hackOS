import { useCallback } from "react";
import {
  type NotificationPreferenceUpdate,
  withNotificationOverrides,
} from "./notification-preferences";
import type { ScheduleItem } from "./schedule";
import {
  CHANNEL,
  isEntrySubscribedFrom,
  itemCategory,
  kindCategory,
  preferenceFor,
} from "./schedule-subscriptions";
import { usePreferenceWrites } from "./use-preference-writes";

export { isEntrySubscribedFrom, itemCategory, kindCategory };

export type CategoryState = "on" | "off" | "partial";

/**
 * H59 per-category schedule notification model. Storage is the existing H51
 * `notification_preferences` table — no new tables:
 *  - `schedule:type:<kind>` enabled=true is the category-wide subscription flag.
 *  - `schedule:<id>` enabled=true is an individual opt-in when its category
 *    isn't subscribed, or a muted entry (enabled=false) when it is.
 * The reminder job (schedule-reminders.ts) already lets an item-level row
 * win over the category one, so muting an entry here actually suppresses it.
 */
export function useScheduleNotifications(items: ScheduleItem[]) {
  const { prefs, load, error, current, save, savingKey } = usePreferenceWrites(
    "schedule-notification-preferences",
    "scheduleReminderError",
  );

  const itemRow = useCallback(
    (itemId: number) =>
      prefs?.overrides.find(
        (row) => row.category === itemCategory(itemId) && row.channel === CHANNEL,
      ),
    [prefs],
  );

  const kindRow = useCallback(
    (kind: string) =>
      prefs?.overrides.find(
        (row) => row.category === kindCategory(kind) && row.channel === CHANNEL,
      ),
    [prefs],
  );

  const isEntrySubscribed = useCallback(
    (item: Pick<ScheduleItem, "id" | "type">): boolean => {
      const own = itemRow(item.id);
      if (own) return own.enabled;
      return item.type ? (kindRow(item.type)?.enabled ?? false) : false;
    },
    [itemRow, kindRow],
  );

  const categoryState = useCallback(
    (kind: string): CategoryState => {
      if (!kindRow(kind)?.enabled) return "off";
      const kindItems = items.filter((item) => item.type === kind);
      const hasMuted = kindItems.some((item) => itemRow(item.id)?.enabled === false);
      return hasMuted ? "partial" : "on";
    },
    [items, itemRow, kindRow],
  );

  const toggleEntry = useCallback(
    (item: ScheduleItem) => {
      const shown = current();
      if (!shown) return;
      const category = itemCategory(item.id);
      const currentlySubscribed = isEntrySubscribedFrom(shown, item);
      const updates: NotificationPreferenceUpdate[] = [
        { category, channel: CHANNEL, enabled: !currentlySubscribed },
      ];

      // Promotion: once every currently-loaded item of this kind has been
      // individually subscribed, fold that into the category flag in the
      // same request instead of issuing a second PUT (H59, issue #626).
      if (
        !currentlySubscribed &&
        item.type &&
        preferenceFor(shown, kindCategory(item.type))?.enabled !== true
      ) {
        const projected = withNotificationOverrides(shown, updates);
        const kindItems = items.filter((candidate) => candidate.type === item.type);
        const allSubscribed = kindItems.every((candidate) =>
          isEntrySubscribedFrom(projected, candidate),
        );
        if (allSubscribed) {
          updates.push({ category: kindCategory(item.type), channel: CHANNEL, enabled: true });
        }
      }

      void save(category, updates);
    },
    [current, items, save],
  );

  const toggleCategory = useCallback(
    (kind: string, enabled: boolean) => {
      const shown = current();
      if (!shown) return;
      const key = kindCategory(kind);
      const kindItems = items.filter((item) => item.type === kind);
      const preferences: NotificationPreferenceUpdate[] = [
        { category: key, channel: CHANNEL, enabled },
        // Clearing the muted (off) or stray individually-subscribed (on)
        // per-item rows keeps a later toggle starting from a clean slate.
        ...kindItems
          .filter((item) => preferenceFor(shown, itemCategory(item.id)) !== undefined)
          .map((item) => ({ category: itemCategory(item.id), channel: CHANNEL, enabled })),
      ];
      void save(key, preferences);
    },
    [current, items, save],
  );

  const retry = useCallback(() => void load(), [load]);

  return {
    ready: Boolean(prefs),
    load,
    isEntrySubscribed,
    categoryState,
    toggleEntry,
    toggleCategory,
    savingKey,
    error,
    retry,
  };
}
