import { createPersistedPrefs } from "./persisted-prefs";

export type PeopleSort = "name:asc" | "name:desc" | "email:asc" | "email:desc";

export interface PeopleListPrefs {
  sort: PeopleSort;
  groupByRole: boolean;
  roles: string[];
  eventAccessOnly: boolean;
}

export const defaultPeopleListPrefs: PeopleListPrefs = {
  sort: "name:asc",
  groupByRole: false,
  roles: [],
  eventAccessOnly: false,
};

const SORTS: PeopleSort[] = ["name:asc", "name:desc", "email:asc", "email:desc"];

const store = createPersistedPrefs<PeopleListPrefs>({
  defaults: defaultPeopleListPrefs,
  key: "hackos.people-list-prefs",
  parse: (value) => {
    if (typeof value !== "object" || value === null) return defaultPeopleListPrefs;
    const stored = value as Partial<PeopleListPrefs>;
    return {
      sort: SORTS.includes(stored.sort as PeopleSort)
        ? (stored.sort as PeopleSort)
        : defaultPeopleListPrefs.sort,
      groupByRole: stored.groupByRole === true,
      roles: Array.isArray(stored.roles)
        ? stored.roles.filter((role): role is string => typeof role === "string")
        : [],
      eventAccessOnly: stored.eventAccessOnly === true,
    };
  },
});

export const hydratePeopleListPrefs = store.hydrate;
export const readPeopleListPrefs = store.read;
export const writePeopleListPrefs = store.write;
export const resetPeopleListPrefs = store.reset;
export const clearPeopleListPrefs = store.clear;
export const usePeopleListPrefs = store.usePrefs;
