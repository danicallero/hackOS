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
  t: number;
  kind: PresenceEventKind;
  /** Set only when kind === "activity". */
  activityName?: string;
}

export interface Interval {
  start: number;
  end: number;
  confirmed: boolean;
}

export interface PresenceBreakdownEntry {
  start: number;
  end: number;
  confirmed: boolean;
  /** The certainty gap lapsed unconfirmed: zero hours. */
  expired: boolean;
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
  /** Set only when the opener/closer is an activity. */
  openedByActivity: string | null;
  closedBy: PresenceEventKind | null;
  /** Set only when the opener/closer is an activity. */
  closedByActivity: string | null;
  conflict: boolean;
}

export const DEFAULT_SUSPICIOUS_GAP_MS = 12 * 60 * 60_000;

const KIND_ORDER: Record<PresenceEventKind, number> = { in: 0, activity: 1, help: 1, out: 2 };

function openWindow(event: PresenceEvent, gap: number, cutoff: number): CertaintyWindow {
  return {
    start: event.t,
    deadline: event.t + gap,
    securedUntil: null,
    status: event.t + gap < cutoff ? "invalid" : "provisional",
    openedBy: event.kind === "out" ? "in" : event.kind,
    openedByActivity: event.kind === "activity" ? (event.activityName ?? null) : null,
    closedBy: null,
    closedByActivity: null,
    conflict: false,
  };
}

function secureWindow(window: CertaintyWindow, event: PresenceEvent): void {
  window.securedUntil = event.t;
  window.closedBy = event.kind;
  window.closedByActivity = event.kind === "activity" ? (event.activityName ?? null) : null;
  window.status = "secured";
}

function sortedSignals(events: PresenceEvent[], cutoff: number): PresenceEvent[] {
  return events
    .filter((event) => event.t <= cutoff)
    .sort((a, b) => a.t - b.t || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

function lapseIfExpired(active: CertaintyWindow | null, t: number): CertaintyWindow | null {
  if (!active || t <= active.deadline) return active;
  active.status = "invalid";
  return null;
}

/** H24 */
function flagConflict(previous: CertaintyWindow | undefined): void {
  if (!previous) return;
  previous.status = "invalid";
  previous.conflict = true;
}

function settleOpenWindow(active: CertaintyWindow | null, cutoff: number): void {
  if (active && active.securedUntil == null) {
    active.status = active.deadline < cutoff ? "invalid" : "provisional";
  }
}

/** H24 */
export function buildCertaintyWindows(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): CertaintyWindow[] {
  const gap = opts.suspiciousGapMs ?? DEFAULT_SUSPICIOUS_GAP_MS;
  const windows: CertaintyWindow[] = [];
  let active: CertaintyWindow | null = null;
  let prevKind: PresenceEventKind | null = null;

  for (const event of sortedSignals(events, cutoff)) {
    active = lapseIfExpired(active, event.t);

    if (event.kind === "out") {
      if (active) secureWindow(active, event);
      active = null;
      prevKind = "out";
      continue;
    }

    if (event.kind === "help") {
      // A checkpoint without a live window proves nothing.
      if (!active) continue;
      secureWindow(active, event);
      active = openWindow(event, gap, cutoff);
      windows.push(active);
      continue;
    }

    if (event.kind === "in" && prevKind === "in") {
      // H24
      flagConflict(windows[windows.length - 1]);
      active = null;
    } else if (active) {
      secureWindow(active, event);
    }

    active = openWindow(event, gap, cutoff);
    windows.push(active);
    prevKind = event.kind;
  }

  settleOpenWindow(active, cutoff);
  return windows;
}

/** H24 */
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

/** H24 */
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

export function totalPresenceMs(
  events: PresenceEvent[],
  cutoff: number,
  opts: PresenceOptions = {},
): number {
  return buildPresenceIntervals(events, cutoff, opts).reduce((s, i) => s + (i.end - i.start), 0);
}

/**
 * H24: provisional intervals are never retained in the anonymous audit record, so anonymization
 * cannot manufacture attendance time.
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

export function isPresentAt(
  events: PresenceEvent[],
  at: number,
  opts: PresenceOptions = {},
): boolean {
  const intervals = buildPresenceIntervals(events, at, opts);
  return intervals.some((i) => i.start <= at && at <= i.end);
}
