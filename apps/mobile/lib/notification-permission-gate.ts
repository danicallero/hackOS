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

/** The system's question has been answered, or this launch has nothing to ask. */
let questionSettled = false;

export function setNotificationQuestionSettled(next: boolean): void {
  if (questionSettled === next) return;
  questionSettled = next;
  for (const listener of listeners) listener();
}

registerSignOutListener(() => {
  setNotificationPermissionGate("unknown");
  setNotificationQuestionSettled(false);
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useNotificationPermissionGate(): NotificationPermissionGate {
  return useSyncExternalStore(
    subscribe,
    () => gate,
    () => gate,
  );
}

/**
 * Whether a first-visit tutorial may open without meeting the system's permission alert: the
 * journey has been read, and the question is either its own step's or already settled (H51).
 */
function launchPromptsSettled(): boolean {
  return gate === "onboarding" || (gate === "free" && questionSettled);
}

export function useLaunchPromptsSettled(): boolean {
  return useSyncExternalStore(subscribe, launchPromptsSettled, launchPromptsSettled);
}
