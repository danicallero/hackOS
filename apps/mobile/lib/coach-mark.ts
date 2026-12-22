import * as SecureStore from "expo-secure-store";

const STORAGE_PREFIX = "hackos.coach-mark-seen";

/** Every hint or first-visit tutorial the device can owe, so signing out can reset them all. */
export const COACH_MARKS = ["projects-queue", "profile-visibility", "contacts"] as const;
export type CoachMarkName = (typeof COACH_MARKS)[number];

// Per install; signing out clears it.
function storageKey(name: CoachMarkName): string {
  return `${STORAGE_PREFIX}.${name}`;
}

export async function hasSeenCoachMark(name: CoachMarkName): Promise<boolean> {
  return (await SecureStore.getItemAsync(storageKey(name))) === "1";
}

export async function markCoachMarkSeen(name: CoachMarkName): Promise<void> {
  await SecureStore.setItemAsync(storageKey(name), "1");
}

export async function resetCoachMarks(): Promise<void> {
  await Promise.all(COACH_MARKS.map((name) => SecureStore.deleteItemAsync(storageKey(name))));
}

const FINISHED_STATUSES = new Set(["completed", "cancelled", "disqualified"]);

export function hasOpenQueueEntry(entries: { status: string }[]): boolean {
  return entries.some((entry) => !FINISHED_STATUSES.has(entry.status));
}

export function shouldShowCoachMark(input: { hasTarget: boolean; seen: boolean | null }): boolean {
  return input.hasTarget && input.seen === false;
}
