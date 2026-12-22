import { REALTIME_LIMITS, type SseEnvelope } from "@hackos/shared/events";

export type ResyncReason = "reconnect" | "gap" | "identity-change" | "foreground";
export type RealtimeConsumer = {
  scope: string;
  events?: readonly string[];
  onEvent?: (event: SseEnvelope) => void;
  onResync?: (context: { reason: ResyncReason; topic: string; lastEventId: string | null }) => void;
  onConnectionChange?: (connected: boolean) => void;
};
const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const PLANNED_REOPEN_MAX_MS = 2000;
/** Every reconnect refetches all live reads, so a stream that keeps dropping must back off. */
const STABLE_CONNECTION_MS = 10_000;
type TopicState = { lastId: number | null; ignoreGap: boolean };

function retryAfter(response: Response): number | null {
  const value = response.headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

/** One transport owner per client instance. Timers/readers are fenced by generation (#892). */
export class RealtimeClient {
  private consumers = new Set<RealtimeConsumer>();
  private topics = new Map<string, TopicState>();
  private controller: AbortController | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private connected = false;
  private opened = false;
  /** Set when a scope-set change deliberately reopened the stream; such a reopen is not a lost connection. */
  private scopeReopenAt: number | null = null;
  private active = true;
  private failures = 0;
  /** Scopes the current or next connection requests: the wanted set plus any lingering ones (#1494). */
  private scopesKey = "";
  /** Scopes consumers want right now; a connection opened without lingering scopes uses exactly this. */
  private wantedKey = "";
  /** Set when a 401/403 stopped retries; cleared when the subscription union changes. */
  private halted = false;
  private shrinkTimer: ReturnType<typeof setTimeout> | null = null;
  private foregroundRecovery = false;
  private physicalClose: (() => void) | null = null;
  private identity: string | number | null = null;
  private origin = "";

  constructor(
    private readonly options: {
      headers?: () => Record<string, string>;
      onResync?: (context: {
        reason: ResyncReason;
        topic: string;
        lastEventId: string | null;
      }) => void;
      onPhysicalConnection?: (url: string, state: "opened" | "closed") => void;
      publicPath?: string;
    } = {},
  ) {}

  /** The session owner, not individual components, establishes account/origin identity. */
  setIdentity(identity: string | number | null, origin: string): void {
    if (identity === this.identity && origin === this.origin) return;
    this.stop();
    this.consumers.clear();
    this.topics.clear();
    this.scopesKey = "";
    this.wantedKey = "";
    this.halted = false;
    this.opened = false;
    this.failures = 0;
    this.identity = identity;
    this.origin = origin;
  }

  subscribe(consumer: RealtimeConsumer): () => void {
    this.consumers.add(consumer);
    try {
      this.updateScopes();
    } catch (error) {
      this.consumers.delete(consumer);
      throw error;
    }
    consumer.onConnectionChange?.(this.connected);
    return () => {
      if (!this.consumers.delete(consumer)) return;
      this.updateScopes();
    };
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (!active) this.stop();
    else {
      this.foregroundRecovery = this.opened;
      for (const state of this.topics.values()) state.ignoreGap = true;
      // The reopen already resyncs everything, so it is the free moment to drop lingering scopes.
      this.scopesKey = this.wantedKey;
      this.schedule(0);
    }
  }

  private state(scope: string): TopicState {
    let state = this.topics.get(scope);
    if (!state) {
      state = { lastId: null, ignoreGap: false };
      this.topics.set(scope, state);
    }
    return state;
  }

  private resync(scope: string, reason: ResyncReason): void {
    const state = this.state(scope);
    const context = {
      reason,
      topic: scope,
      lastEventId: state.lastId === null ? null : String(state.lastId),
    };
    this.options.onResync?.(context);
    for (const consumer of this.consumers) {
      if (consumer.scope === scope) consumer.onResync?.(context);
    }
  }

  private resyncAll(reason: ResyncReason): void {
    for (const scope of new Set([...this.consumers].map((consumer) => consumer.scope)))
      this.resync(scope, reason);
  }

  private status(connected: boolean): void {
    this.connected = connected;
    for (const consumer of this.consumers) consumer.onConnectionChange?.(connected);
  }

  /**
   * Joining a scope needs a reopen (the server authorizes the union before the response
   * opens), but leaving one does not: the open stream keeps scopes nobody wants so that
   * navigating back to a page never reopens it (#1494). Dispatch already drops events
   * without a consumer. The union only shrinks when the last consumer leaves, after
   * SCOPE_LINGER_MS, or at the next reconnect/foreground, which resync anyway.
   */
  private updateScopes(): void {
    const scopes = [...new Set([...this.consumers].map((consumer) => consumer.scope))].sort(
      byCodeUnit,
    );
    const wantedKey = scopes.join(",");
    if (wantedKey === this.wantedKey) return;
    if (
      scopes.length > REALTIME_LIMITS.MAX_SCOPES ||
      wantedKey.length > REALTIME_LIMITS.MAX_QUERY_LENGTH
    ) {
      throw new Error("Realtime subscription limit exceeded");
    }
    this.wantedKey = wantedKey;
    for (const scope of this.topics.keys()) if (!scopes.includes(scope)) this.topics.delete(scope);
    // A stream stopped by 401/403 or without consumers has no lingering scopes to keep.
    const open = this.scopesKey && wantedKey && !this.halted ? this.scopesKey.split(",") : [];
    if (open.length && scopes.every((scope) => open.includes(scope))) {
      this.armShrink();
      return;
    }
    const union = [...new Set([...scopes, ...open])].sort(byCodeUnit);
    const unionKey = union.join(",");
    const fits =
      union.length <= REALTIME_LIMITS.MAX_SCOPES &&
      unionKey.length <= REALTIME_LIMITS.MAX_QUERY_LENGTH;
    this.scopesKey = fits ? unionKey : wantedKey;
    this.halted = false;
    this.reopen(true);
  }

  private reopen(planned: boolean): void {
    // Abort before scheduling the replacement: there is never a second active reader.
    if (planned && this.opened && this.scopesKey) this.scopeReopenAt = Date.now();
    this.stop();
    this.failures = 0;
    if (this.scopesKey) {
      this.schedule(REALTIME_LIMITS.SUBSCRIPTION_DEBOUNCE_MS);
      this.armShrink();
    } else this.opened = false;
  }

  private armShrink(): void {
    if (this.shrinkTimer) clearTimeout(this.shrinkTimer);
    this.shrinkTimer = null;
    if (!this.wantedKey || this.scopesKey === this.wantedKey) return;
    this.shrinkTimer = setTimeout(() => {
      this.shrinkTimer = null;
      if (this.scopesKey === this.wantedKey) return;
      this.scopesKey = this.wantedKey;
      // Consumers that stayed did not just mount, so this reopen resyncs them.
      this.reopen(false);
    }, REALTIME_LIMITS.SCOPE_LINGER_MS);
  }

  private stop(): void {
    this.generation++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.physicalClose?.();
    this.physicalClose = null;
    void this.reader?.cancel().catch(() => undefined);
    this.reader = null;
    this.controller?.abort();
    this.controller = null;
    this.status(false);
  }

  private schedule(delay: number): void {
    if (!this.active || !this.scopesKey || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.connect();
    }, delay);
  }

  private dispatch(block: string): void {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    let event: SseEnvelope;
    try {
      event = JSON.parse(data) as SseEnvelope;
    } catch {
      return;
    }
    const scope = event.topic ?? (this.options.publicPath ? this.scopesKey : undefined);
    if (
      !scope ||
      typeof event.type !== "string" ||
      ![...this.consumers].some((consumer) => consumer.scope === scope)
    )
      return;
    const state = this.state(scope);
    const id = Number(event.id);
    let gap = false;
    if (Number.isSafeInteger(id) && id > 0) {
      gap = state.lastId !== null && id !== state.lastId + 1 && !state.ignoreGap;
      if (gap) this.resync(scope, "gap");
      state.lastId = id;
      state.ignoreGap = false;
    }
    // Gap recovery already refetches the model; dispatching the same hint doubles reads.
    if (gap) return;
    const callbacks = new Set<NonNullable<RealtimeConsumer["onEvent"]>>();
    for (const consumer of this.consumers) {
      if (consumer.scope === scope && (!consumer.events || consumer.events.includes(event.type))) {
        if (consumer.onEvent) callbacks.add(consumer.onEvent);
      }
    }
    for (const callback of callbacks) callback(event);
  }

  private async connect(): Promise<void> {
    if (!this.active || !this.scopesKey) return;
    const generation = ++this.generation;
    const controller = new AbortController();
    this.controller = controller;
    const path =
      this.options.publicPath ??
      `/api/realtime/stream?scopes=${encodeURIComponent(this.scopesKey)}`;
    const url = `${this.origin}${path}`;
    const current = () => generation === this.generation && !controller.signal.aborted;
    let delay: number | null = null;
    let connectedAt: number | null = null;
    let terminal = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    this.options.onPhysicalConnection?.(url, "opened");
    let physicalClosed = false;
    const closePhysical = () => {
      if (physicalClosed) return;
      physicalClosed = true;
      this.options.onPhysicalConnection?.(url, "closed");
    };
    this.physicalClose = closePhysical;
    try {
      const response = await fetch(url, {
        credentials: "include",
        headers: { accept: "text/event-stream", ...this.options.headers?.() },
        signal: controller.signal,
      });
      if (!current()) {
        await response.body?.cancel();
        return;
      }
      if (!response.ok || !response.body) {
        delay = retryAfter(response);
        // A forbidden union that still holds lingering scopes may be refused only because of
        // them (e.g. a capability the account lost); retry with just the wanted scopes (#1494).
        terminal =
          (response.status === 401 || response.status === 403) && this.scopesKey === this.wantedKey;
        if (terminal) this.halted = true;
        if (terminal) this.resyncAll("identity-change");
        await response.body?.cancel();
        return;
      }
      const contentType = response.headers
        .get("content-type")
        ?.split(";", 1)[0]
        ?.trim()
        .toLowerCase();
      if (contentType !== "text/event-stream") {
        await response.body.cancel();
        return;
      }
      connectedAt = Date.now();
      this.armShrink();
      this.status(true);
      // A reopen caused by pages joining/leaving scopes is quick and planned: the
      // consumers that just mounted fetched fresh data themselves, and refetching
      // every live query on each navigation duplicated me/notifications/etc.
      const plannedReopen =
        this.scopeReopenAt !== null && Date.now() - this.scopeReopenAt < PLANNED_REOPEN_MAX_MS;
      this.scopeReopenAt = null;
      if (this.opened && !plannedReopen)
        this.resyncAll(this.foregroundRecovery ? "foreground" : "reconnect");
      this.foregroundRecovery = false;
      this.opened = true;
      for (const state of this.topics.values()) state.ignoreGap = true;
      reader = response.body.getReader();
      this.reader = reader;
      const decoder = new TextDecoder();
      let buffer = "";
      while (current()) {
        const { done, value } = await reader.read();
        if (!current() || done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replaceAll("\r\n", "\n");
        if (new TextEncoder().encode(buffer).byteLength > REALTIME_LIMITS.MAX_BUFFER_BYTES)
          throw new Error("Realtime buffer limit exceeded");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0 && current()) {
          this.dispatch(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch {
      // Transport failures recover below; stale generations cannot schedule retries.
    } finally {
      void reader?.cancel().catch(() => undefined);
      controller.abort();
      closePhysical();
      if (generation === this.generation) {
        this.physicalClose = null;
        this.reader = null;
        this.controller = null;
        this.status(false);
        if (!terminal) {
          if (connectedAt !== null && Date.now() - connectedAt >= STABLE_CONNECTION_MS)
            this.failures = 0;
          // Any new connection is a full resync, so it carries only the scopes consumers want.
          this.scopesKey = this.wantedKey;
          const backoff = Math.min(1000 * 2 ** Math.min(this.failures++, 5), 30_000);
          // Retry-After is a minimum, including values greater than our local backoff cap.
          this.schedule(Math.max(delay ?? 0, backoff) + Math.floor(Math.random() * 250));
        }
      }
    }
  }
}
