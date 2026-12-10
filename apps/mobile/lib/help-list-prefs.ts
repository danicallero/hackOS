import { useReducer } from "react";
import type { HelpRequest, RequestSort } from "./help-desk";

export type HelpListView = "mine" | "help";

export interface HelpListPrefs {
  /** Null keeps the server's first-come queue order. */
  sort: RequestSort | null;
  statuses: HelpRequest["status"][];
  challengeIds: number[];
  /** Help view only: hide what other helpers took or closed. */
  mineOnly: boolean;
  /** Sections: by state (live, then closed) or by challenge. */
  groupBy: "status" | "challenge";
}

/** The help view starts in the queue's own order; one's own requests start newest first. */
export function defaultHelpListPrefs(view: HelpListView): HelpListPrefs {
  return {
    sort: view === "help" ? null : "newest",
    statuses: [],
    challengeIds: [],
    mineOnly: false,
    groupBy: "status",
  };
}

// Module scope: a choice lasts for the session, across leaving and reopening the help desk.
const session = new Map<HelpListView, HelpListPrefs>();

export function readHelpListPrefs(view: HelpListView): HelpListPrefs {
  return session.get(view) ?? defaultHelpListPrefs(view);
}

export function writeHelpListPrefs(view: HelpListView, patch: Partial<HelpListPrefs>) {
  session.set(view, { ...readHelpListPrefs(view), ...patch });
}

export function resetHelpListPrefs(view?: HelpListView) {
  if (view) session.delete(view);
  else session.clear();
}

export function useHelpListPrefs(view: HelpListView | undefined) {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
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
