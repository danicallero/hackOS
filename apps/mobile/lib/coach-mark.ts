import * as SecureStore from "expo-secure-store";

const STORAGE_PREFIX = "hackos.coach-mark-seen";

/** Every hint or first-visit tutorial the device can owe, so signing out can reset them all. */
export const COACH_MARKS = ["projects-queue", "profile-visibility", "contacts"] as const;
export type CoachMarkName = (typeof COACH_MARKS)[number];

// Per install; signing out clears it, so the next sign-in sees the hint once more.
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

/** A queue entry that is still ahead of the team or in progress. */
const FINISHED_STATUSES = new Set(["completed", "cancelled", "disqualified"]);

export function hasOpenQueueEntry(entries: { status: string }[]): boolean {
  return entries.some((entry) => !FINISHED_STATUSES.has(entry.status));
}

/** Shows once ever: only with something to point at, and never again after it was seen. */
export function shouldShowCoachMark(input: { hasTarget: boolean; seen: boolean | null }): boolean {
  return input.hasTarget && input.seen === false;
}
