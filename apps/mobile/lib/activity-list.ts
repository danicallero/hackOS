import { ACTIVITY_KINDS, type ActivityKind } from "@hackos/shared/activity-kinds";
import type { ScannerActivity } from "@/lib/scanner-types";

/** The scanner snapshot carries no end time, so this stands in for one. */
const STILL_RUNNING_MS = 2 * 60 * 60 * 1000;

export function activityKinds(items: ScannerActivity[], locale?: string): string[] {
  const present = new Set(items.map((item) => item.category));
  const known = ACTIVITY_KINDS.filter((kind) => present.has(kind));
  // Categories are free text in the DB (`activities.category`), so anything
  // outside the built-in list still needs a way through the filter.
  const extra = [...present].filter((kind) => !ACTIVITY_KINDS.includes(kind as ActivityKind));
  return [...known, ...extra.sort((a, b) => a.localeCompare(b, locale))];
}

export function filterActivities(
  items: ScannerActivity[],
  { query, kinds }: { query: string; kinds: readonly string[] },
): ScannerActivity[] {
  const needle = query.trim().toLocaleLowerCase();
  return items.filter((item) => {
    if (kinds.length > 0 && !kinds.includes(item.category)) return false;
    if (!needle) return true;
    return item.name.toLocaleLowerCase().includes(needle);
  });
}

/** Null once everything is too far in the past to be worth pointing at. */
export function closestActivity(
  items: ScannerActivity[],
  now: number,
): { id: number; running: boolean } | null {
  let running: { id: number; at: number } | null = null;
  let next: { id: number; at: number } | null = null;
  for (const item of items) {
    const at = item.startsAt ? Date.parse(item.startsAt) : Number.NaN;
    if (Number.isNaN(at)) continue;
    if (at <= now) {
      // Most recently started wins — that's the session still open.
      if (now - at <= STILL_RUNNING_MS && (!running || at > running.at))
        running = { id: item.id, at };
    } else if (!next || at < next.at) {
      next = { id: item.id, at };
    }
  }
  if (running && next) {
    return now - running.at <= next.at - now
      ? { id: running.id, running: true }
      : { id: next.id, running: false };
  }
  if (running) return { id: running.id, running: true };
  return next ? { id: next.id, running: false } : null;
}

/**
 * A fresh array on each 15s sync tick would re-render every row and bounce the scroll offset under
 * the large title.
 */
export function sameActivities(a: ScannerActivity[], b: ScannerActivity[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((item, index) => {
    const other = b[index];
    return (
      item.id === other.id &&
      item.name === other.name &&
      item.category === other.category &&
      item.requiresScan === other.requiresScan &&
      item.startsAt === other.startsAt
    );
  });
}
