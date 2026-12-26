import { isDeepStrictEqual } from "node:util";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { TV_CONNECTIONS_MODE } from "@hackos/shared/tv-connections";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  type EventSettings,
  lockEventSettings,
  readEventSettings,
  saveEventSettings,
} from "../../lib/event-info.js";
import { broadcast } from "../../lib/sse.js";
import { valkey } from "../../lib/valkey.js";

/** H42 */
const TV_MODE_KEY = "tv:mode";

export type TvModeName =
  | "rooms"
  | "schedule"
  | "sponsors"
  | "wifi"
  | "live"
  | "github"
  | typeof TV_CONNECTIONS_MODE;

export interface TvMode {
  mode: TvModeName;
  payload: unknown;
  /** null until an operator selects a mode. */
  broadcastAt: string | null;
}

export interface TvState extends TvMode {
  source: "manual" | "default";
}

const TV_MODE_NAMES: readonly TvModeName[] = [
  "rooms",
  "schedule",
  "sponsors",
  "wifi",
  "live",
  "github",
  TV_CONNECTIONS_MODE,
];

function isTvModeName(value: unknown): value is TvModeName {
  return TV_MODE_NAMES.includes(value as TvModeName);
}

/** Valkey is disposable, so stale or malformed selections are discarded. */
function isTvOverride(value: unknown): value is TvMode {
  if (!value || typeof value !== "object") return false;
  const override = value as Record<string, unknown>;
  return (
    isTvModeName(override.mode) && "payload" in override && typeof override.broadcastAt === "string"
  );
}

const DEFAULT_MODE: TvMode = {
  mode: "rooms",
  payload: null,
  broadcastAt: null,
};

async function getTvMode(): Promise<TvMode | null> {
  try {
    const raw = await valkey.get(TV_MODE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isTvOverride(parsed)) return parsed;

    await valkey.del(TV_MODE_KEY);
    return null;
  } catch (err) {
    // #535: the selection is ephemeral; a broker outage must not block the public TV.
    console.warn("[tv] Valkey mode unavailable; using default rooms", err);
    return null;
  }
}

export type TvLanguage = "es" | "gl" | "en";

export interface TvVenueConfig {
  wifi: { ssid: string; password: string | null } | null;
  /** null follows the default. */
  language: TvLanguage | null;
}

function toTvLanguage(value: unknown): TvLanguage | null {
  return value === "es" || value === "gl" || value === "en" ? value : null;
}

/** H42: kept off /api/public/event, which backs the public website. */
export async function tvVenueConfig(): Promise<TvVenueConfig> {
  return toTvVenueConfig(await readEventSettings(pool, "current"));
}

function toTvVenueConfig(event: EventSettings): TvVenueConfig {
  return {
    wifi: event.wifi_ssid ? { ssid: event.wifi_ssid, password: event.wifi_password || null } : null,
    language: toTvLanguage(event.tv_language),
  };
}

/**
 * An operator setting, never the caller's preference: a staff cookie in the kiosk browser
 * must not change a public screen.
 */
export async function setTvLanguage(
  language: TvLanguage | null,
  actorId: number | null,
): Promise<TvVenueConfig> {
  const config = await withTransaction(async (client) => {
    await lockEventSettings(client);
    await saveEventSettings(client, { tv_language: language });
    const next = toTvVenueConfig(await readEventSettings(client, "current"));
    await audit(client, {
      actorId,
      entityType: "event_config",
      entityId: 1,
      action: "update",
      after: { tvLanguage: next.language },
    });
    return next;
  });
  await broadcast(SSE_TOPICS.TV, EVENTS.TV_CONFIG_CHANGED, {});
  return config;
}

export async function resolveTvState(): Promise<TvState> {
  const selected = await getTvMode();
  if (selected) return { ...selected, source: "manual" };
  return { ...DEFAULT_MODE, source: "default" };
}

/** Saved with its entry: neither stays if the other fails. */
async function saveTvMode(next: TvMode | null, actorId: number | null): Promise<void> {
  const before = (await getTvMode()) ?? DEFAULT_MODE;
  const after = next ?? DEFAULT_MODE;
  await withTransaction(async (client) => {
    const entry = { actorId, entityType: "event_config", entityId: 1 } as const;
    if (before.mode !== after.mode)
      await audit(client, {
        ...entry,
        action: "tv_mode_changed",
        before: { mode: before.mode },
        after: { mode: after.mode },
      });
    else if (!isDeepStrictEqual(before.payload, after.payload))
      await audit(client, { ...entry, action: "tv_blocks_changed" });
    if (next) await valkey.set(TV_MODE_KEY, JSON.stringify(next));
    else await valkey.del(TV_MODE_KEY);
  });
}

export async function setTvMode(
  mode: TvModeName,
  payload: unknown,
  actorId: number | null,
): Promise<TvState> {
  const value: TvMode = {
    mode,
    payload: payload ?? null,
    broadcastAt: new Date().toISOString(),
  };
  await saveTvMode(value, actorId);
  return publishTvState();
}

export async function clearTvMode(actorId: number | null): Promise<TvState> {
  await saveTvMode(null, actorId);
  return publishTvState();
}

async function publishTvState(): Promise<TvState> {
  const state = await resolveTvState();
  await broadcast(SSE_TOPICS.TV, EVENTS.TV_MODE_CHANGED, state);
  return state;
}
