import * as SecureStore from "expo-secure-store";
import { useEffect, useReducer } from "react";
import type { HelpRequest, RequestSort } from "./help-desk";

export type HelpListView = "mine" | "help";

export interface HelpListPrefs {
  /** Null keeps the server's first-come queue order. */
  sort: RequestSort | null;
  statuses: HelpRequest["status"][];
  challengeIds: number[];
  /** Collapsed section keys for this view. */
  collapsed: string[];
  /** Sections: by state (live, then closed) or by challenge. */
  groupBy: "status" | "challenge";
}

/** The help view starts in the queue's own order; one's own requests start newest first. */
export function defaultHelpListPrefs(view: HelpListView): HelpListPrefs {
  return {
    sort: view === "help" ? null : "newest",
    statuses: [],
    challengeIds: [],
    collapsed: [],
    groupBy: "status",
  };
}

const STORAGE_KEY = "hackos.help-list-prefs";
const VIEWS: HelpListView[] = ["mine", "help"];

// Module scope serves reads synchronously; SecureStore keeps the choice across launches.
const session = new Map<HelpListView, HelpListPrefs>();
const listeners = new Set<() => void>();
let hydration: Promise<void> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function validPrefs(view: HelpListView, value: unknown): HelpListPrefs {
  const base = defaultHelpListPrefs(view);
  if (typeof value !== "object" || value === null) return base;
  const stored = value as Partial<HelpListPrefs>;
  return {
    sort:
      stored.sort === "newest" || stored.sort === "oldest" || stored.sort === null
        ? stored.sort
        : base.sort,
    statuses: Array.isArray(stored.statuses) ? stored.statuses : base.statuses,
    challengeIds: Array.isArray(stored.challengeIds) ? stored.challengeIds : base.challengeIds,
    collapsed: Array.isArray(stored.collapsed)
      ? stored.collapsed.filter((item): item is string => typeof item === "string")
      : base.collapsed,
    groupBy: stored.groupBy === "challenge" ? "challenge" : "status",
  };
}

function persist() {
  const snapshot = JSON.stringify(Object.fromEntries(session));
  writeQueue = writeQueue
    .catch(() => {})
    .then(() => SecureStore.setItemAsync(STORAGE_KEY, snapshot));
}

/** Loads the saved choices once; views already changed this session keep their newer value. */
export function hydrateHelpListPrefs(): Promise<void> {
  hydration ??= (async () => {
    try {
      const stored = await SecureStore.getItemAsync(STORAGE_KEY);
      if (!stored) return;
      const parsed: Record<string, unknown> = JSON.parse(stored);
      for (const view of VIEWS) {
        if (!session.has(view) && parsed[view] !== undefined) {
          session.set(view, validPrefs(view, parsed[view]));
        }
      }
    } catch {
      // An unreadable saved choice falls back to the defaults.
    }
    for (const listener of listeners) listener();
  })();
  return hydration;
}

export function readHelpListPrefs(view: HelpListView): HelpListPrefs {
  return session.get(view) ?? defaultHelpListPrefs(view);
}

export function writeHelpListPrefs(view: HelpListView, patch: Partial<HelpListPrefs>) {
  session.set(view, { ...readHelpListPrefs(view), ...patch });
  persist();
  for (const listener of listeners) listener();
}

export function resetHelpListPrefs(view?: HelpListView) {
  if (view) session.delete(view);
  else session.clear();
  persist();
  for (const listener of listeners) listener();
}

/** Signing out forgets the device's choices, like the other per-person hints. */
export async function clearHelpListPrefs(): Promise<void> {
  session.clear();
  hydration = null;
  await writeQueue.catch(() => {});
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}

export function useHelpListPrefs(view: HelpListView | undefined) {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    listeners.add(refresh);
    void hydrateHelpListPrefs();
    return () => {
      listeners.delete(refresh);
    };
  }, []);
  const prefs = view ? readHelpListPrefs(view) : defaultHelpListPrefs("mine");
  return {
    prefs,
    update: (patch: Partial<HelpListPrefs>) => {
      if (!view) return;
      writeHelpListPrefs(view, patch);
      refresh();
    },
    reset: () => {
      if (!view) return;
      resetHelpListPrefs(view);
      refresh();
    },
  };
}
