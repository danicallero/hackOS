import type { NotificationPreferences } from "./notification-preferences";

type Listener = () => void;

const listenersByCategory = new Map<string, Set<Listener>>();
const changeListeners = new Set<Listener>();
const preferenceChangeListeners = new Set<(preferences: NotificationPreferences) => void>();

/**
 * Lets a mounted screen react to a push by `category`
 * (apps/api/src/modules/notifications/channels/push.ts) instead of waiting for its next poll.
 */
export function subscribeToCategory(category: string, listener: Listener): () => void {
  let set = listenersByCategory.get(category);
  if (!set) {
    set = new Set();
    listenersByCategory.set(category, set);
  }
  set.add(listener);
  return () => set.delete(listener);
}

export function emitCategory(category: string | undefined): void {
  if (!category) return;
  for (const listener of listenersByCategory.get(category) ?? []) listener();
  for (const listener of changeListeners) listener();
}

/** Subscribe to any inbox-affecting notification event, regardless of category. */
export function subscribeToNotificationChanges(listener: Listener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function emitNotificationChange(): void {
  for (const listener of changeListeners) listener();
}

/** Subscribe to preference snapshots without waking inbox or unread counters. */
export function subscribeToNotificationPreferenceChanges(
  listener: (preferences: NotificationPreferences) => void,
): () => void {
  preferenceChangeListeners.add(listener);
  return () => preferenceChangeListeners.delete(listener);
}

export function emitNotificationPreferenceChange(preferences: NotificationPreferences): void {
  for (const listener of preferenceChangeListeners) listener(preferences);
}
