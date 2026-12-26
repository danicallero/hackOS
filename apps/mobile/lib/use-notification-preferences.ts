import { channelEnabled, emailLocked } from "@hackos/shared/notification-channels";
import { useCallback, useEffect, useMemo } from "react";
import type { NotificationChannel } from "./notification-preferences";
import { usePreferenceWrites } from "./use-preference-writes";

const VALID_CHANNELS: NotificationChannel[] = ["in_app", "email", "push"];

/** Drops any stale channel a device cached before a channel was retired (e.g. the old Discord channel). */
export function validChannels(channels: NotificationChannel[]): NotificationChannel[] {
  return channels.filter((channel) => VALID_CHANNELS.includes(channel));
}

/**
 * H51: per-category, per-channel notification preferences with optimistic
 * toggles.
 */
export function useNotificationPreferences() {
  const { prefs, loading, error, staleSince, load, current, save, savingKey } = usePreferenceWrites(
    "notification-preferences",
    "changesNotSaved",
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Older cached payloads lack the device fields: assume a device, so email stays an opt-in.
  const channelState = useMemo(
    () => ({
      mandatoryCategories: prefs?.mandatoryCategories ?? [],
      emailOptInCategories: prefs?.emailOptInCategories ?? [],
      hasPushDevice: prefs?.hasPushDevice ?? true,
      overrides: prefs?.overrides ?? [],
    }),
    [prefs],
  );

  const enabledFor = useCallback(
    (category: string, channel: NotificationChannel): boolean => {
      // Queue staff alerts are opt-in; every other category follows the shared rule.
      if (category === "queue.staff") {
        return (
          channelState.overrides.find((row) => row.category === category && row.channel === channel)
            ?.enabled ?? false
        );
      }
      return channelEnabled(channelState, category, channel);
    },
    [channelState],
  );

  const emailLockedFor = useCallback(
    (category: string) => emailLocked(channelState, category),
    [channelState],
  );

  async function setChannels(
    category: string,
    changes: Array<{ channel: NotificationChannel; enabled: boolean }>,
  ): Promise<void> {
    if (!current() || !changes.length) return;
    await save(
      `${category}:${changes[0].channel}`,
      changes.map((change) => ({ category, ...change })),
    );
  }

  function toggle(category: string, channel: NotificationChannel, enabled: boolean) {
    return setChannels(category, [{ channel, enabled }]);
  }

  return {
    prefs,
    channels: prefs ? validChannels(prefs.channels) : [],
    loading,
    error,
    staleSince,
    load,
    enabledFor,
    emailLockedFor,
    toggle,
    setChannels,
    savingKey,
  };
}
