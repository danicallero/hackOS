import * as SecureStore from "expo-secure-store";
import { useEffect, useReducer } from "react";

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

const STORAGE_KEY = "hackos.people-list-prefs";
const SORTS: PeopleSort[] = ["name:asc", "name:desc", "email:asc", "email:desc"];

// Module scope serves reads synchronously; SecureStore keeps the choice across launches.
let session: PeopleListPrefs | null = null;
const listeners = new Set<() => void>();
let hydration: Promise<void> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function validPrefs(value: unknown): PeopleListPrefs {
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
}

function persist() {
  const snapshot = JSON.stringify(session);
  writeQueue = writeQueue
    .catch(() => {})
    .then(() => SecureStore.setItemAsync(STORAGE_KEY, snapshot));
}

/** Loads the saved choices once; a choice already made this session keeps its newer value. */
export function hydratePeopleListPrefs(): Promise<void> {
  hydration ??= (async () => {
    try {
      const stored = await SecureStore.getItemAsync(STORAGE_KEY);
      if (stored && !session) session = validPrefs(JSON.parse(stored));
    } catch {
      // An unreadable saved choice falls back to the defaults.
    }
    for (const listener of listeners) listener();
  })();
  return hydration;
}

export function readPeopleListPrefs(): PeopleListPrefs {
  return session ?? defaultPeopleListPrefs;
}

export function writePeopleListPrefs(patch: Partial<PeopleListPrefs>) {
  session = { ...readPeopleListPrefs(), ...patch };
  persist();
}

export function resetPeopleListPrefs() {
  session = null;
  persist();
}

/** Signing out forgets the device's choices, like the other per-person hints. */
export async function clearPeopleListPrefs(): Promise<void> {
  session = null;
  hydration = null;
  await writeQueue.catch(() => {});
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}

export function usePeopleListPrefs() {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    listeners.add(refresh);
    void hydratePeopleListPrefs();
    return () => {
      listeners.delete(refresh);
    };
  }, []);
  return {
    prefs: readPeopleListPrefs(),
    update: (patch: Partial<PeopleListPrefs>) => {
      writePeopleListPrefs(patch);
      refresh();
    },
  };
}
