import { api } from "./api";
import { invalidateServerState } from "./server-state";

/**
 * Shared by the diary list and a person's page (#1495): mutations must call
 * `invalidateDiary` or the next mount reads the 30 s copy.
 */
export const DIARY_KEY = ["me", "diary"] as const;

export const fetchDiary = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/me/diary", { signal });

export const DIARY_SPONSORS_KEY = ["me", "diary", "sponsors"] as const;

export function invalidateDiary() {
  invalidateServerState(DIARY_KEY);
  invalidateServerState(DIARY_SPONSORS_KEY);
}
