import { TV_CONNECTIONS_MODE, type TvConnectionsResponse } from "@hackos/shared/tv-connections";
import { api } from "@/lib/api";
import { readServerState, revalidateServerState, writeServerState } from "@/lib/server-state";
import type { Language, PublicEvent } from "@/lib/types";

/**
 * TV display model (H41/H42): the mode currently selected for every venue
 * screen and the pure logic its views use. Kept out of components so the
 * state machines are unit-tested rather than eyeballed on a projector.
 */

type TvModeName =
  | "rooms"
  | "schedule"
  | "sponsors"
  | "wifi"
  | "live"
  | "github"
  | typeof TV_CONNECTIONS_MODE;

/** Modes organizers may select from the TV control surface. */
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

/** The resolved state of the fleet: what to show, and why. */
export interface TvState {
  mode: TvModeName;
  payload: unknown;
  broadcastAt: string | null;
  source: "manual" | "default";
}

export interface TvVenueConfig {
  wifi: { ssid: string; password: string | null } | null;
  /** Operator-chosen language every screen renders in; null follows the default. */
  language: Language | null;
}

// ── api ──────────────────────────────────────────────────────────────────
// Every wall read omits session cookies: a signed-in organiser opening the wall sees what any visitor sees.
export const getTvState = (signal?: AbortSignal) =>
  api.get<TvState>("/api/tv/mode", { signal, credentials: "omit" });
/** Public, unauthenticated, active-edition-only connections snapshot (#934, #935). */
export const getTvConnections = (signal?: AbortSignal) =>
  api.get<TvConnectionsResponse>("/api/tv/connections", { signal, credentials: "omit" });
export const getTvVenueConfig = (signal?: AbortSignal) =>
  api.get<TvVenueConfig>("/api/tv/config", { signal, credentials: "omit" });

/**
 * The operator surfaces (control page and its draft preview) are one document,
 * so they share one read per URL through the server-state cache (#1495). The
 * public kiosk (`/tv`, also embedded as the control page's mirror iframe) is a
 * separate document and keeps reading `getTvState`/`getTvVenueConfig` raw: it
 * must refetch on every wall invalidation. A mutation writes its response to the
 * cache so readers follow it.
 */
export const TV_STATE_KEY = ["tv", "mode"] as const;
export const TV_CONFIG_KEY = ["tv", "config"] as const;
/** Reuses a read younger than 30 s. */
export const readTvState = () => readServerState(TV_STATE_KEY, getTvState);
export const readTvVenueConfig = () => readServerState(TV_CONFIG_KEY, getTvVenueConfig);
/** Always reads the API, joining a read already in flight (operator retry and SSE refresh). */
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
/** Sets the wall's fixed display language; null clears the override. */
export const setTvLanguage = async (language: Language | null) => {
  const next = await api.patch<TvVenueConfig>("/api/tv/config", { language });
  writeServerState(TV_CONFIG_KEY, next);
  return next;
};

// ── live screen configuration ────────────────────────────────────────────

/** What the countdown counts to. "auto" reuses the public site's phase logic. */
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

/**
 * A broadcast payload is `unknown` by the time it reaches a screen — it may
 * comes from the operator's selected mode. Every block falls back to its
 * default rather than disappearing, so a malformed payload never leaves a
 * blank wall.
 */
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

type ResolvedTimer =
  /** Defer to the shared hacking/judging phase logic (components/public/timer.tsx). */
  { kind: "phase" } | { kind: "fixed"; endsAt: string; label: string | null };

/**
 * A configured target that has no date set (judging window never filled in, a
 * custom timer with no datetime) falls back to the phase logic rather than
 * rendering a dead "--:--:--".
 */
export function resolveTimer(config: LiveScreenConfig, event: PublicEvent | null): ResolvedTimer {
  const { target, label, endsAt } = config.timer;
  if (target === "auto") return { kind: "phase" };
  const value = target === "custom" ? endsAt : (event?.[target] ?? null);
  if (!value) return { kind: "phase" };
  return { kind: "fixed", endsAt: value, label };
}

export const DEFAULT_ROTATION_SECONDS = 30;

// ── schedule window ──────────────────────────────────────────────────────

interface ScheduleWindowItem {
  id: number;
  startsAt: string;
  endsAt: string;
}

interface ScheduleWindow<T> {
  /** The whole agenda in chronological order — the screen renders it and scrolls. */
  ordered: T[];
  /**
   * Row to scroll to the top of the visible block. Clamped so the last page
   * stays full instead of the block emptying out as the day ends.
   */
  startIndex: number;
  /** Index (within `ordered`) of the first activity that hasn't finished; -1 once the day is over. */
  firstUpcomingIndex: number;
}

/**
 * Where the agenda block should be parked: on the first activity that hasn't
 * finished, so what's happening now and next is always in view without anyone
 * scrolling (H42). Whatever is currently running stays visible rather than
 * scrolling away the moment it starts.
 */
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
  // Never scroll past the point where the block would show blank rows.
  const lastUsefulStart = Math.max(0, ordered.length - visible);
  const startIndex =
    firstUpcoming === -1 ? lastUsefulStart : Math.min(firstUpcoming, lastUsefulStart);
  return { ordered, startIndex, firstUpcomingIndex: firstUpcoming };
}

// ── sponsor grid ─────────────────────────────────────────────────────────

/** Logo-shaped tiles: wide rectangles, never stretched to fill a column. */
const SPONSOR_TILE_ASPECT = 3 / 2;

/**
 * The fewest columns whose rows still fit the block — fewest columns means the
 * widest tile, and since tiles keep a logo aspect ratio, the widest tile is the
 * biggest logo. Never one column (that wastes the block's width and looks like
 * a mistake), never more columns than there are sponsors.
 *
 * Falls back to the most columns allowed when nothing fits: at that point the
 * grid is overflowing whatever we choose, and smaller tiles overflow least.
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

// ── Wi-Fi join code ──────────────────────────────────────────────────────

/**
 * The `WIFI:` payload phone cameras understand as "join this network", so a
 * participant points at the screen instead of typing a password off a wall
 * (H42). Rendered locally, never through a QR web service: the screens may
 * have no internet, and the venue password is not something to hand to a
 * third party.
 *
 * Security type is inferred rather than configured — a network with a
 * password is WPA in every venue we serve, and one without is open.
 */
export function wifiJoinCode(wifi: { ssid: string; password: string | null }): string {
  // Order matters to some scanners: T (type) before S (ssid) before P.
  const quote = (value: string) => value.replace(/([\\;,:"])/g, "\\$1");
  const type = wifi.password ? "WPA" : "nopass";
  const password = wifi.password ? `P:${quote(wifi.password)};` : "";
  return `WIFI:T:${type};S:${quote(wifi.ssid)};${password};`;
}
