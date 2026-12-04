import { api } from "./api";
import { invalidateServerState } from "./server-state";

/**
 * The reader's diary has one cache entry shared by the diary list and a
 * person's page (#1495). Anything that adds, edits or removes an entry calls
 * `invalidateDiary` so the next mount reads the API instead of the 30 s copy.
 */
export const DIARY_KEY = ["me", "diary"] as const;

export const fetchDiary = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/me/diary", { signal });

export const DIARY_SPONSORS_KEY = ["me", "diary", "sponsors"] as const;

export function invalidateDiary() {
  invalidateServerState(DIARY_KEY);
  invalidateServerState(DIARY_SPONSORS_KEY);
}
