/**
 * Lets a back link use real history, keeping search, filters and scroll. Entries the
 * app did not stamp are unknown, so callers fall back to a fixed route.
 */
const POSITION_KEY = "__hackosHistoryPosition";

interface HistoryEntry {
  url: string;
  label: string | null;
}
const locations = new Map<number, HistoryEntry>();
const listeners = new Set<() => void>();
const notify = () => {
  // H44, H63: Next updates history in an insertion effect; notify after that commit.
  queueMicrotask(() => {
    for (const listener of listeners) listener();
  });
};

export function subscribeInAppHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
let restore: (() => void) | null = null;

function positionOf(state: unknown): number | null {
  const value = (state as Record<string, unknown> | null)?.[POSITION_KEY];
  return typeof value === "number" ? value : null;
}

function stamp(state: unknown, position: number): unknown {
  const base = state && typeof state === "object" ? state : {};
  return { ...base, [POSITION_KEY]: position };
}

function locationOf(url: string | URL | null | undefined): string {
  const target = new URL(String(url ?? window.location.href), window.location.href);
  return `${target.pathname}${target.search}`;
}

/** An immersive page is a detour, never named as the way back (H44, H73). */
function leavingHeading(known: string | null): string | null {
  if (document.querySelector("[data-immersive-page]")) return null;
  const heading = document.querySelector<HTMLElement>("main h1");
  // Views under one shared title are told apart by the name of the view.
  return heading?.dataset.viewTitle || heading?.textContent?.trim() || known;
}

/** Idempotent. */
export function installInAppHistory(): void {
  if (restore || typeof window === "undefined") return;
  const { pushState, replaceState } = window.history;
  const current = positionOf(window.history.state);
  if (current === null) {
    replaceState.call(window.history, stamp(window.history.state, 0), "", window.location.href);
    locations.set(0, { url: locationOf(window.location.href), label: null });
  } else {
    locations.set(current, { url: locationOf(window.location.href), label: null });
  }

  window.history.pushState = function patchedPush(state, unused, url) {
    const position = (positionOf(window.history.state) ?? -1) + 1;
    for (const key of [...locations.keys()]) if (key >= position) locations.delete(key);
    const previous = locations.get(position - 1);
    if (previous) previous.label = leavingHeading(previous.label);
    locations.set(position, { url: locationOf(url), label: null });
    const result = pushState.call(window.history, stamp(state, position), unused, url);
    notify();
    return result;
  };
  window.history.replaceState = function patchedReplace(state, unused, url) {
    const position = positionOf(window.history.state) ?? 0;
    const previous = locations.get(position);
    locations.set(position, { url: locationOf(url), label: previous?.label ?? null });
    const result = replaceState.call(window.history, stamp(state, position), unused, url);
    notify();
    return result;
  };
  window.addEventListener("popstate", notify);
  notify();
  restore = () => {
    window.removeEventListener("popstate", notify);
    window.history.pushState = pushState;
    window.history.replaceState = replaceState;
    locations.clear();
    restore = null;
  };
}

/** Test hook. */
export function uninstallInAppHistory(): void {
  restore?.();
}

export function previousInAppEntry(): HistoryEntry | null {
  if (typeof window === "undefined") return null;
  const position = positionOf(window.history.state);
  if (position === null || position < 1) return null;
  return locations.get(position - 1) ?? null;
}
