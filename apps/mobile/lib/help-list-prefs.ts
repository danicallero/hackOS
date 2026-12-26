import type { HelpRequest } from "@hackos/shared/help-desk";
import type { RequestSort } from "./help-list-prefs-types";
import { createPersistedPrefs } from "./persisted-prefs";

export type HelpListView = "mine" | "help";

export interface HelpListPrefs {
  /** Null keeps the server's first-come queue order. */
  sort: RequestSort | null;
  statuses: HelpRequest["status"][];
  challengeIds: number[];
  collapsed: string[];
  /** Sections: by state (live, then closed) or by challenge. */
  groupBy: "status" | "challenge";
}

export function defaultHelpListPrefs(view: HelpListView): HelpListPrefs {
  return {
    sort: view === "help" ? null : "newest",
    statuses: [],
    challengeIds: [],
    collapsed: [],
    groupBy: "status",
  };
}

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

const defaults = { mine: defaultHelpListPrefs("mine"), help: defaultHelpListPrefs("help") };

const store = createPersistedPrefs<Record<HelpListView, HelpListPrefs>>({
  defaults,
  key: "hackos.help-list-prefs",
  parse: (value) => {
    const stored = (typeof value === "object" && value !== null ? value : {}) as Partial<
      Record<HelpListView, unknown>
    >;
    return { mine: validPrefs("mine", stored.mine), help: validPrefs("help", stored.help) };
  },
});

export const hydrateHelpListPrefs = store.hydrate;
export const resetHelpListPrefs = store.reset;
export const clearHelpListPrefs = store.clear;

export function readHelpListPrefs(view: HelpListView): HelpListPrefs {
  return store.read()[view];
}

export function writeHelpListPrefs(view: HelpListView, patch: Partial<HelpListPrefs>) {
  store.write({ [view]: { ...readHelpListPrefs(view), ...patch } });
}

export function useHelpListPrefs(view: HelpListView | undefined) {
  const { prefs } = store.usePrefs();
  return {
    prefs: view ? prefs[view] : defaults.mine,
    update: (patch: Partial<HelpListPrefs>) => {
      if (view) writeHelpListPrefs(view, patch);
    },
  };
}
