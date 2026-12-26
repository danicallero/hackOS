import { useCallback, useEffect } from "react";
import { apiErrorText } from "@/lib/api-error-reason";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { apiFetch } from "./api";
import { haptic } from "./haptics";
import { useMeContext } from "./me-context";
import {
  emitNotificationPreferenceChange,
  subscribeToNotificationPreferenceChanges,
} from "./notification-events";
import {
  type NotificationPreferences,
  type NotificationPreferenceUpdate,
  saveNotificationPreferences,
  withNotificationOverrides,
} from "./notification-preferences";
import { useCachedApi } from "./use-cached-api";
import { useOptimisticWrites } from "./use-optimistic-writes";

const fetchPreferences = () =>
  apiFetch<NotificationPreferences>("/api/me/notification-preferences");

/**
 * The account's notification preferences (H51, H59) with changes shown at once. Every screen
 * that shows them follows the ones saved on the others (#626).
 */
export function usePreferenceWrites(cacheName: string, failureText: MessageKey) {
  const { me } = useMeContext();
  const { t } = useLocale();
  const { data, setData, ...read } = useCachedApi(
    `user:${me?.id ?? "unknown"}:${cacheName}`,
    fetchPreferences,
    { enabled: me !== null },
  );
  useEffect(() => subscribeToNotificationPreferenceChanges((next) => setData(next)), [setData]);

  const {
    value: prefs,
    current,
    enqueue,
    savingKey,
  } = useOptimisticWrites(data, (saved) => {
    setData(saved);
    emitNotificationPreferenceChange(saved);
  });

  const save = useCallback(
    async (key: string, updates: NotificationPreferenceUpdate[]): Promise<void> => {
      void haptic("selection");
      await enqueue({
        key,
        apply: (state) => withNotificationOverrides(state, updates),
        send: () => saveNotificationPreferences(updates),
        onFailure: (cause) =>
          showFailure(cause, apiErrorText(cause, t, t(failureText)), () => void save(key, updates)),
      });
    },
    [enqueue, failureText, t],
  );

  return { ...read, prefs, current, save, savingKey };
}
