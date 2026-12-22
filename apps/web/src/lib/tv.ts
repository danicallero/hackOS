import { TV_CONNECTIONS_MODE, type TvConnectionsResponse } from "@hackos/shared/tv-connections";
import { api } from "@/lib/api";
import { readServerState, revalidateServerState, writeServerState } from "@/lib/server-state";
import type { Language, PublicEvent } from "@/lib/types";

// H41/H42: kept out of components so the logic is unit-testable.

type TvModeName =
  | "rooms"
  | "schedule"
  | "sponsors"
  | "wifi"
  | "live"
  | "github"
  | typeof TV_CONNECTIONS_MODE;

export const TV_CONTROL_MODES = [
  "live",
  "rooms",
  "schedule",
  "sponsors",
  "wifi",
  "github",
  TV_CONNECTIONS_MODE,
] as const;
export type TvControlMode = (typeof TV_CONTROL_MODES)[number];

export interface TvState {
  mode: TvModeName;
  payload: unknown;
  broadcastAt: string | null;
  source: "manual" | "default";
}

export interface TvVenueConfig {
  wifi: { ssid: string; password: string | null } | null;
  /** Null follows the default. */
  language: Language | null;
}

// Wall reads omit cookies so a signed-in organiser sees what any visitor sees.
export const getTvState = (signal?: AbortSignal) =>
  api.get<TvState>("/api/tv/mode", { signal, credentials: "omit" });
/** #934, #935 */
export const getTvConnections = (signal?: AbortSignal) =>
  api.get<TvConnectionsResponse>("/api/tv/connections", { signal, credentials: "omit" });
export const getTvVenueConfig = (signal?: AbortSignal) =>
  api.get<TvVenueConfig>("/api/tv/config", { signal, credentials: "omit" });

/**
 * Operator surfaces share one read per URL through the cache (#1495). The `/tv` kiosk reads raw
 * because it must refetch on every wall invalidation.
 */
export const TV_STATE_KEY = ["tv", "mode"] as const;
export const TV_CONFIG_KEY = ["tv", "config"] as const;
export const readTvState = () => readServerState(TV_STATE_KEY, getTvState);
export const readTvVenueConfig = () => readServerState(TV_CONFIG_KEY, getTvVenueConfig);
export const revalidateTvState = () => revalidateServerState(TV_STATE_KEY, getTvState);
export const revalidateTvVenueConfig = () => revalidateServerState(TV_CONFIG_KEY, getTvVenueConfig);

export const setTvMode = async (mode: TvModeName, payload: unknown = null) => {
  const next = await api.patch<TvState>("/api/tv/mode", { mode, payload });
  writeServerState(TV_STATE_KEY, next);
  return next;
};
export const clearTvMode = async () => {
  const next = await api.delete<TvState>("/api/tv/mode");
  writeServerState(TV_STATE_KEY, next);
  return next;
};
/** Null clears the override. */
export const setTvLanguage = async (language: Language | null) => {
  const next = await api.patch<TvVenueConfig>("/api/tv/config", { language });
  writeServerState(TV_CONFIG_KEY, next);
  return next;
};

/** "auto" follows the public site's phase logic. */
export type TimerTarget =
  | "auto"
  | "hackingStartsAt"
  | "hackingEndsAt"
  | "judgingStartsAt"
  | "judgingEndsAt"
  | "custom";

const TIMER_TARGETS: TimerTarget[] = [
  "auto",
  "hackingStartsAt",
  "hackingEndsAt",
  "judgingStartsAt",
  "judgingEndsAt",
  "custom",
];

export interface LiveScreenConfig {
  timer: { show: boolean; target: TimerTarget; label: string | null; endsAt: string | null };
  schedule: { show: boolean; upcoming: number };
  sponsors: { show: boolean };
  wifi: { show: boolean; showPassword: boolean; showQr: boolean };
}

export const DEFAULT_LIVE_CONFIG: LiveScreenConfig = {
  timer: { show: true, target: "auto", label: null, endsAt: null },
  schedule: { show: true, upcoming: 6 },
  sponsors: { show: true },
  wifi: { show: true, showPassword: true, showQr: true },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** A broadcast payload is untrusted: each block falls back to its default so the wall is never blank. */
export function liveConfigFrom(payload: unknown): LiveScreenConfig {
  if (!isRecord(payload)) return DEFAULT_LIVE_CONFIG;
  const timer = isRecord(payload.timer) ? payload.timer : {};
  const schedule = isRecord(payload.schedule) ? payload.schedule : {};
  const sponsors = isRecord(payload.sponsors) ? payload.sponsors : {};
  const wifi = isRecord(payload.wifi) ? payload.wifi : {};
  const target = TIMER_TARGETS.includes(timer.target as TimerTarget)
    ? (timer.target as TimerTarget)
    : DEFAULT_LIVE_CONFIG.timer.target;
  const upcoming = Number(schedule.upcoming);
  return {
    timer: {
      show: bool(timer.show, DEFAULT_LIVE_CONFIG.timer.show),
      target,
      label: text(timer.label),
      endsAt: text(timer.endsAt),
    },
    schedule: {
      show: bool(schedule.show, DEFAULT_LIVE_CONFIG.schedule.show),
      upcoming:
        Number.isFinite(upcoming) && upcoming > 0
          ? Math.min(20, Math.floor(upcoming))
          : DEFAULT_LIVE_CONFIG.schedule.upcoming,
    },
    sponsors: { show: bool(sponsors.show, DEFAULT_LIVE_CONFIG.sponsors.show) },
    wifi: {
      show: bool(wifi.show, DEFAULT_LIVE_CONFIG.wifi.show),
      showPassword: bool(wifi.showPassword, DEFAULT_LIVE_CONFIG.wifi.showPassword),
      showQr: bool(wifi.showQr, DEFAULT_LIVE_CONFIG.wifi.showQr),
    },
  };
}

type ResolvedTimer = { kind: "phase" } | { kind: "fixed"; endsAt: string; label: string | null };

/** A target with no date falls back to the phase logic rather than a dead "--:--:--". */
export function resolveTimer(config: LiveScreenConfig, event: PublicEvent | null): ResolvedTimer {
  const { target, label, endsAt } = config.timer;
  if (target === "auto") return { kind: "phase" };
  const value = target === "custom" ? endsAt : (event?.[target] ?? null);
  if (!value) return { kind: "phase" };
  return { kind: "fixed", endsAt: value, label };
}

export const DEFAULT_ROTATION_SECONDS = 30;

/** Below the floor rows crowd; above the ceiling a portrait screen spreads them into islands. */
export const SCHEDULE_ROW_MIN_EM = 3.6;
export const SCHEDULE_ROW_MAX_EM = 5.5;

/** Only whole rows, so the last one is never cut by the block's edge. */
export function scheduleRows(
  heightEm: number,
  wanted: number,
  fill: boolean,
): { rows: number; rowEm: number } {
  if (heightEm <= 0) return { rows: wanted, rowEm: 0 };
  const fit = Math.max(1, Math.floor(heightEm / SCHEDULE_ROW_MIN_EM));
  const filled = fill ? Math.ceil(heightEm / SCHEDULE_ROW_MAX_EM) : 0;
  const rows = Math.min(fit, Math.max(1, wanted, filled));
  return { rows, rowEm: Math.min(SCHEDULE_ROW_MAX_EM, heightEm / rows) };
}

interface ScheduleWindowItem {
  id: number;
  startsAt: string;
  endsAt: string;
}

interface ScheduleWindow<T> {
  ordered: T[];
  /** Clamped so the last page stays full. */
  startIndex: number;
  /** -1 once the day is over. */
  firstUpcomingIndex: number;
}

/** What is running stays in view rather than scrolling away when it starts (H42). */
export function upcomingWindow<T extends ScheduleWindowItem>(
  items: T[],
  now: number,
  visible: number,
): ScheduleWindow<T> {
  const ordered = [...items].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );
  if (ordered.length === 0 || visible <= 0) {
    return { ordered, startIndex: 0, firstUpcomingIndex: -1 };
  }
  const firstUpcoming = ordered.findIndex((item) => new Date(item.endsAt).getTime() > now);
  const lastUsefulStart = Math.max(0, ordered.length - visible);
  const startIndex =
    firstUpcoming === -1 ? lastUsefulStart : Math.min(firstUpcoming, lastUsefulStart);
  return { ordered, startIndex, firstUpcomingIndex: firstUpcoming };
}

/** More at once would be too small to read; the rest leads the list. */
const MAX_FOCUS = 3;

/**
 * H42: what to put in front: everything running, latest start first so a talk is not buried under
 * an all-day activity; with nothing running, whatever starts next.
 */
export function agendaAt<T extends ScheduleWindowItem>(
  items: T[],
  now: number,
): { focus: T[]; running: boolean; later: T[] } {
  const start = (item: T) => Date.parse(item.startsAt);
  const pending = items
    .filter((item) => Date.parse(item.endsAt) > now)
    .sort((a, b) => start(a) - start(b));
  const upcoming = pending.filter((item) => start(item) > now);
  const current = pending.filter((item) => start(item) <= now).reverse();
  if (current.length > 0)
    return {
      focus: current.slice(0, MAX_FOCUS),
      running: true,
      later: [...current.slice(MAX_FOCUS), ...upcoming],
    };
  const first = upcoming[0];
  const focus = first
    ? upcoming.filter((item) => start(item) === start(first)).slice(0, MAX_FOCUS)
    : [];
  return { focus, running: false, later: upcoming.slice(focus.length) };
}

const SPONSOR_TILE_ASPECT = 3 / 2;

/**
 * Fewest columns that fit gives the biggest logo. Never one column, never more than there are
 * sponsors; when nothing fits, the most columns overflow least.
 */
export function bestSponsorColumns(opts: {
  count: number;
  width: number;
  height: number;
  gap: number;
  maxColumns: number;
}): number {
  const { count, width, height, gap, maxColumns } = opts;
  const cap = Math.max(2, Math.min(maxColumns, count));
  if (count === 0 || width <= 0 || height <= 0) return Math.min(2, cap);
  for (let columns = 2; columns <= cap; columns += 1) {
    const tileWidth = (width - gap * (columns - 1)) / columns;
    const tileHeight = tileWidth / SPONSOR_TILE_ASPECT;
    const rows = Math.ceil(count / columns);
    if (rows * tileHeight + gap * (rows - 1) <= height) return columns;
  }
  return cap;
}

/**
 * H42: rendered locally, never through a QR web service: the screens may be offline and the
 * venue password must not reach a third party. A password implies WPA.
 */
export function wifiJoinCode(wifi: { ssid: string; password: string | null }): string {
  // Order matters to some scanners: T before S before P.
  const quote = (value: string) => value.replace(/([\\;,:"])/g, "\\$1");
  const type = wifi.password ? "WPA" : "nopass";
  const password = wifi.password ? `P:${quote(wifi.password)};` : "";
  return `WIFI:T:${type};S:${quote(wifi.ssid)};${password};`;
}
