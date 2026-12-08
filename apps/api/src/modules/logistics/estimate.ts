/**
 * Pure presence-credit calculation. An entry or activity opens a provisional
 * session. An exit inside the configured certainty window confirms the whole
 * interval; an activity inside it confirms time up to that signal and renews
 * the window. If the window expires without either signal, the provisional
 * part is worth zero hours. Raw logs remain untouched for manual review.
 *
 * Illegal state (H24): two consecutive door `in` signals with no exit or
 * activity between them. The second `in` proves the person was *outside* just
 * before it, so it cannot secure the previous entry's window — that window is
 * marked `conflict` and credits zero hours until staff insert the missing
 * exit/activity. The scan endpoint rejects this sequence at write time; it can
 * only appear through manual log edits.
 *
 * `help` (H66, H24): a help request resolved in person is a checkpoint, like
 * an activity, but weaker: it can only secure (and renew) a window a door
 * entry or activity already opened, up to its own time. With no live window it
 * is ignored, it never opens presence on its own, and it does not count as a
 * door signal (it neither resets nor causes the in→in conflict).
 */

export type PresenceEventKind = "in" | "out" | "activity" | "help";

export interface PresenceEvent {
  /** epoch milliseconds */
  t: number;
  kind: PresenceEventKind;
  /** Name of the activity that produced this signal; only set when kind === "activity". */
  activityName?: string;
}

export interface Interval {
  /** epoch milliseconds */
  start: number;
  end: number;
  /** True when `end` is a real door `out`; false for activity-backed/provisional time. */
  confirmed: boolean;
}

export interface PresenceBreakdownEntry {
  /** epoch milliseconds */
  start: number;
  end: number;
  /** True when `end` is a real door `out`; false for activity-backed/provisional time. */
  confirmed: boolean;
  /** True when the window's certainty gap lapsed with no confirming signal — contributes zero hours. */
  expired: boolean;
  /** Name of the activity that opened or closed this window, if any. */
  activityName: string | null;
}

export interface PresenceOptions {
  /** Time allowed for an exit/activity to validate the provisional session. */
  suspiciousGapMs?: number;
}

export interface CertaintyWindow {
  start: number;
  deadline: number;
  securedUntil: number | null;
  status: "secured" | "provisional" | "invalid";
  openedBy: "in" | "activity" | "help";
  /** Name of the activity that opened this window, when openedBy === "activity". */
  openedByActivity: string | null;
  closedBy: PresenceEventKind | null;
  /** Name of the activity that closed this window, when closedBy === "activity". */
  closedByActivity: string | null;
  /** True when a second door `in` arrived before any exit/activity closed this window. */
  conflict: boolean;
}

// Default policy; event_config can override it.
export const DEFAULT_SUSPICIOUS_GAP_MS = 12 * 60 * 60_000; // 12h

const KIND_ORDER: Record<PresenceEventKind, number> = { in: 0, activity: 1, help: 1, out: 2 };

interface WindowScan {
  windows: CertaintyWindow[];
  active: CertaintyWindow | null;
  prevKind: PresenceEventKind | null;
  gap: number;
  cutoff: number;
}

const activityNameOf = (event: PresenceEvent) =>
  event.kind === "activity" ? (event.activityName ?? null) : null;

function secureWindow(window: CertaintyWindow, event: PresenceEvent) {
  window.securedUntil = event.t;
  window.closedBy = event.kind;
  window.closedByActivity = activityNameOf(event);
  window.status = "secured";
}

function openWindow(scan: WindowScan, event: PresenceEvent, openedBy: CertaintyWindow["openedBy"]) {
  const next: CertaintyWindow = {
    start: event.t,
    deadline: event.t + scan.gap,
    securedUntil: null,
    status: event.t + scan.gap < scan.cutoff ? "invalid" : "provisional",
    openedBy,
    openedByActivity: activityNameOf(event),
    closedBy: null,
    closedByActivity: null,
    conflict: false,
  };
  scan.windows.push(next);
  scan.active = next;
}

function applyExit(scan: WindowScan, event: PresenceEvent) {
  if (scan.active) secureWindow(scan.active, event);
  scan.active = null;
  scan.prevKind = "out";
}

// A checkpoint without a live window proves nothing: it is skipped entirely.
// Otherwise it renews like an activity but keeps the last door/activity kind.
function applyCheckpoint(scan: WindowScan, event: PresenceEvent) {
  if (!scan.active) return;
  secureWindow(scan.active, event);
  openWindow(scan, event, "help");
}

function applyEntry(scan: WindowScan, event: PresenceEvent) {
  if (event.kind === "in" && scan.prevKind === "in") {
    // Illegal in→in: the previous entry's window can't be trusted — the
    // person was outside just before this scan. Zero credit until staff
    // insert the missing exit/activity between the two entries.
    const previous = scan.windows[scan.windows.length - 1];
    if (previous) {
      previous.status = "invalid";
      previous.conflict = true;
    }
    scan.active = null;
  } else if (scan.active) {
    secureWindow(scan.active, event);
  }
  openWindow(scan, event, event.kind as "in" | "activity");
  scan.prevKind = event.kind;
}

/** Explain the rolling certainty policy one window at a time for admin UI. */
export function buildCertaintyWindows(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): CertaintyWindow[] {
  const sorted = events
    .filter((event) => event.t <= cutoff)
    .sort((a, b) => a.t - b.t || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const scan: WindowScan = {
    windows: [],
    active: null,
    prevKind: null,
    gap: opts.suspiciousGapMs ?? DEFAULT_SUSPICIOUS_GAP_MS,
    cutoff,
  };

  for (const event of sorted) {
    if (scan.active && event.t > scan.active.deadline) {
      scan.active.status = "invalid";
      scan.active = null;
    }
    if (event.kind === "out") applyExit(scan, event);
    else if (event.kind === "help") applyCheckpoint(scan, event);
    else applyEntry(scan, event);
  }

  const { active } = scan;
  if (active && active.securedUntil == null)
    active.status = active.deadline < cutoff ? "invalid" : "provisional";
  return scan.windows;
}

/**
 * Build credited intervals from signals at or before `cutoff`. An active
 * provisional interval is shown up to cutoff; after expiry it disappears
 * unless another signal validated part of it.
 */
export function buildPresenceIntervals(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): Interval[] {
  return buildCertaintyWindows(events, cutoff, opts).flatMap((window) => {
    if (window.status === "invalid") return [];
    const end = window.securedUntil ?? Math.min(window.deadline, cutoff);
    if (end <= window.start) return [];
    return [
      {
        start: window.start,
        end,
        confirmed: window.closedBy === "out",
      },
    ];
  });
}

/**
 * Full window breakdown for the CSV export (H24): unlike `buildPresenceIntervals`,
 * this also includes windows that expired with no confirming signal (`expired:
 * true`, contributing zero hours) so staff can audit what didn't count, and
 * attributes each window to the activity that opened/closed it, if any.
 */
export function buildPresenceBreakdown(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): PresenceBreakdownEntry[] {
  return buildCertaintyWindows(events, cutoff, opts).flatMap((window) => {
    const expired = window.status === "invalid";
    const end = expired
      ? Math.min(window.deadline, cutoff)
      : (window.securedUntil ?? Math.min(window.deadline, cutoff));
    if (end <= window.start) return [];
    return [
      {
        start: window.start,
        end,
        confirmed: window.closedBy === "out",
        expired,
        activityName: window.closedByActivity ?? window.openedByActivity ?? null,
      },
    ];
  });
}

/** Total presumed presence in ms up to `cutoff`. */
export function totalPresenceMs(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): number {
  return buildPresenceIntervals(events, cutoff, opts).reduce((s, i) => s + (i.end - i.start), 0);
}

/**
 * Time that is safe to carry into the permanent anonymous audit record.
 * Provisional live intervals are useful to staff but are intentionally not
 * retained: only a door exit or an activity inside the certainty window can
 * secure an interval. Invalid/conflicting and expired sessions contribute
 * zero, so anonymization cannot manufacture attendance time.
 */
export function guaranteedPresenceMs(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): number {
  return buildCertaintyWindows(events, cutoff, opts).reduce((total, window) => {
    if (window.status !== "secured" || window.securedUntil == null) return total;
    return total + Math.max(0, window.securedUntil - window.start);
  }, 0);
}

/** Whether the person is estimated present at instant `at` (for occupancy). */
export function isPresentAt(
  events: PresenceEvent[],
  at: number,
  opts: PresenceOptions = {},
): boolean {
  const intervals = buildPresenceIntervals(events, at, opts);
  return intervals.some((i) => i.start <= at && at <= i.end);
}
