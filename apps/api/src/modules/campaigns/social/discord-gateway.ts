import { randomInt } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { createDiscordApi, type DiscordSettings, discordAnswers } from "./discord-api.js";
import { SocialProviderError } from "./provider.js";

/**
 * Discord only shows a bot as online while it holds a Gateway connection (#1420).
 * https://docs.discord.com/developers/events/gateway
 */

const TIMING = {
  backoffMs: 2_000,
  maxBackoffMs: 300_000,
  /** One that ends sooner counts as a failure. With the longest wait, that is some 600 a day at most. */
  stableMs: 600_000,
  helloMs: 30_000,
  stopMs: 1_000,
};

/**
 * Discord resets the bot's token when the 1000 session starts of a day run out. What is left is
 * asked before each one, because only Discord counts the ones of other processes and restarts.
 */
const RESERVED_STARTS = 100;

const OP = {
  dispatch: 0,
  heartbeat: 1,
  identify: 2,
  resume: 6,
  reconnect: 7,
  invalidSession: 9,
  hello: 10,
  heartbeatAck: 11,
} as const;

/** https://docs.discord.com/developers/topics/opcodes-and-status-codes#gateway-gateway-close-event-codes */
const FINAL_CODES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);
const SESSION_LOST_CODES = new Set([4003, 4007, 4009]);

/** With 1000 or 1001 Discord ends the session, and it could not be resumed. */
const CLOSE_TO_RESUME = 4000;
const CLOSE_FOR_GOOD = 1000;

const frameSchema = z.object({
  op: z.number(),
  d: z.unknown(),
  s: z.number().nullish(),
  t: z.string().nullish(),
});
const helloSchema = z.object({ heartbeat_interval: z.number().positive() });
const readySchema = z.object({ session_id: z.string(), resume_gateway_url: z.string() });

export interface GatewaySettings extends DiscordSettings {
  timing?: Partial<typeof TIMING>;
}

interface Session {
  id: string;
  url: string;
  sequence: number | null;
}

interface Ending {
  cause: string;
  /** The one to resume. Without it, the next connection starts another. */
  session: Session | null;
  isFinal?: boolean;
  wasStable?: boolean;
  waitMs?: number;
}

/** Returns how to go offline, which never rejects and takes `stopMs` at most. */
export function stayOnline(settings: GatewaySettings): () => Promise<void> {
  const timing = { ...TIMING, ...settings.timing };
  const stopping = new AbortController();
  const running = keepConnected(settings, timing, stopping.signal).catch((error: Error) => {
    if (!stopping.signal.aborted) console.error(`[discord] presence stopped: ${error.message}`);
  });
  return async () => {
    stopping.abort();
    await Promise.race([running, sleep(timing.stopMs)]);
  };
}

async function keepConnected(
  settings: GatewaySettings,
  timing: typeof TIMING,
  signal: AbortSignal,
): Promise<void> {
  let session: Session | null = null;
  let failures = 0;
  while (!signal.aborted) {
    const ending: Ending = await connect(settings, timing, session, signal);
    if (signal.aborted) return;
    if (ending.isFinal) {
      console.error(`[discord] offline until the next start: ${ending.cause}`);
      return;
    }
    session = ending.session;
    if (ending.wasStable) failures = 0;
    const backoff = Math.min(timing.maxBackoffMs, timing.backoffMs * 2 ** failures);
    failures += 1;
    const delay = Math.max(ending.waitMs ?? 0, randomInt(backoff / 2, backoff));
    console.warn(`[discord] ${ending.cause}, connecting again in ${Math.ceil(delay / 1000)} s`);
    await sleep(delay, undefined, { signal });
  }
}

async function connect(
  settings: GatewaySettings,
  timing: typeof TIMING,
  session: Session | null,
  signal: AbortSignal,
): Promise<Ending> {
  try {
    if (session) return await hold(session.url, settings.token, timing, session, signal);
    const { url, session_start_limit: starts } = await createDiscordApi(settings).read(
      "find gateway",
      discordAnswers.gateway,
      "/gateway/bot",
    );
    if (starts.remaining <= RESERVED_STARTS) {
      const cause = `only ${starts.remaining} session starts left today`;
      return { cause, session: null, waitMs: starts.reset_after };
    }
    if (signal.aborted) return { cause: "stopped", session: null };
    return await hold(url, settings.token, timing, null, signal);
  } catch (error) {
    const { message } = error as Error;
    if (!(error instanceof SocialProviderError)) return { cause: message, session: null };
    return {
      cause: message,
      session: null,
      isFinal: error.code === "provider_not_configured",
      waitMs: (error.details.retryAfterSeconds ?? 0) * 1000,
    };
  }
}

function gatewayUrl(base: string): URL {
  const url = new URL(base);
  url.searchParams.set("v", "10");
  url.searchParams.set("encoding", "json");
  return url;
}

/** One connection, from opening it until it ends for whatever reason. */
function hold(
  url: string,
  token: string,
  timing: typeof TIMING,
  resumed: Session | null,
  signal: AbortSignal,
): Promise<Ending> {
  return new Promise((resolve) => {
    const socket = new WebSocket(gatewayUrl(url));
    const listening = new AbortController();
    let session = resumed;
    let sequence = resumed?.sequence ?? null;
    let onlineSince: number | null = null;
    let isAcknowledged = true;
    let timer = setTimeout(() => leave("no greeting from Discord"), timing.helloMs);

    const end = (cause: string, canResume: boolean, isFinal = false) => {
      clearTimeout(timer);
      listening.abort();
      const wasStable = onlineSince !== null && Date.now() - onlineSince >= timing.stableMs;
      const next = canResume && session ? { ...session, sequence } : null;
      resolve({ cause, session: next, isFinal, wasStable });
    };
    // Its close event is not awaited: a dead connection never gives one.
    const leave = (cause: string, canResume = onlineSince !== null) => {
      socket.close(CLOSE_TO_RESUME);
      end(cause, canResume);
    };
    const send = (op: number, d: unknown) => socket.send(JSON.stringify({ op, d }));

    const beat = (intervalMs: number) => {
      if (!isAcknowledged) return leave("heartbeat not answered");
      isAcknowledged = false;
      send(OP.heartbeat, sequence);
      timer = setTimeout(() => beat(intervalMs), intervalMs);
    };

    const greet = (intervalMs: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => beat(intervalMs), randomInt(Math.ceil(intervalMs)));
      if (session) return send(OP.resume, { token, session_id: session.id, seq: sequence });
      send(OP.identify, {
        token,
        intents: 0,
        properties: { os: process.platform, browser: "hackos", device: "hackos" },
        presence: { since: null, activities: [], status: "online", afk: false },
      });
    };

    const receive = (data: unknown) => {
      const { op, d, s, t } = frameSchema.parse(JSON.parse(String(data)));
      if (typeof s === "number") sequence = s;
      if (op === OP.hello) greet(helloSchema.parse(d).heartbeat_interval);
      else if (op === OP.heartbeat) send(OP.heartbeat, sequence);
      else if (op === OP.heartbeatAck) isAcknowledged = true;
      else if (op === OP.reconnect) leave("Discord asked to reconnect", true);
      else if (op === OP.invalidSession) leave("session not valid", d === true);
      else if (op === OP.dispatch && (t === "READY" || t === "RESUMED")) {
        if (t === "READY") {
          const ready = readySchema.parse(d);
          session = { id: ready.session_id, url: ready.resume_gateway_url, sequence };
        }
        onlineSince = Date.now();
        console.log("[discord] online");
      }
    };

    const whileOpen = { signal: listening.signal };
    socket.addEventListener(
      "message",
      ({ data }) => {
        try {
          receive(data);
        } catch {
          leave("message not understood");
        }
      },
      whileOpen,
    );
    socket.addEventListener(
      "close",
      ({ code }) => {
        const canResume = onlineSince !== null && !SESSION_LOST_CODES.has(code);
        end(`connection closed with ${code}`, canResume, FINAL_CODES.has(code));
      },
      whileOpen,
    );
    // Node 22 gives no close event when the connection could not be opened.
    socket.addEventListener(
      "error",
      () => end("connection failed", onlineSince !== null),
      whileOpen,
    );
    signal.addEventListener("abort", () => socket.close(CLOSE_FOR_GOOD), whileOpen);
  });
}
