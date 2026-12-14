import { useSyncExternalStore } from "react";
import { registerSignOutListener } from "./sign-out-events";

/**
 * Who may ask this device for notification permission. The onboarding journey explains the
 * prompt in its own step, so until the journey is read the app must not ask, and while that
 * step is still open the step owns the question.
 */
export type NotificationPermissionGate = "unknown" | "onboarding" | "free";

let gate: NotificationPermissionGate = "unknown";
const listeners = new Set<() => void>();

export function setNotificationPermissionGate(next: NotificationPermissionGate): void {
  if (gate === next) return;
  gate = next;
  for (const listener of listeners) listener();
}

registerSignOutListener(() => setNotificationPermissionGate("unknown"));

export function useNotificationPermissionGate(): NotificationPermissionGate {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => gate,
    () => gate,
  );
}
