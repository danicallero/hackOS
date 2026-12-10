import { createPersistedPrefs } from "./persisted-prefs";

export type ScheduleSort = "time:asc" | "time:desc" | "title:asc" | "title:desc";

export interface ScheduleListPrefs {
  sort: ScheduleSort;
  kinds: string[];
  scannableOnly: boolean;
}

export const defaultScheduleListPrefs: ScheduleListPrefs = {
  sort: "time:asc",
  kinds: [],
  scannableOnly: false,
};

const SORTS: ScheduleSort[] = ["time:asc", "time:desc", "title:asc", "title:desc"];

const store = createPersistedPrefs<ScheduleListPrefs>({
  defaults: defaultScheduleListPrefs,
  key: "hackos.schedule-list-prefs",
  parse: (value) => {
    if (typeof value !== "object" || value === null) return defaultScheduleListPrefs;
    const stored = value as Partial<ScheduleListPrefs>;
    return {
      sort: SORTS.includes(stored.sort as ScheduleSort)
        ? (stored.sort as ScheduleSort)
        : defaultScheduleListPrefs.sort,
      kinds: Array.isArray(stored.kinds)
        ? stored.kinds.filter((kind): kind is string => typeof kind === "string")
        : [],
      scannableOnly: stored.scannableOnly === true,
    };
  },
});

export const readScheduleListPrefs = store.read;
export const writeScheduleListPrefs = store.write;
export const resetScheduleListPrefs = store.reset;
export const clearScheduleListPrefs = store.clear;
export const useScheduleListPrefs = store.usePrefs;
