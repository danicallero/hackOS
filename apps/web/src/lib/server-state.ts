// Not a second session model: SessionProvider supplies the identity boundary.
// Callers invalidate after mutations and SSE signals, then re-read the API.
export type ServerStateKey = readonly unknown[];

const DATA_TTL_MS = 30_000;

/** Older data may still be painted on mount while a fresh read runs. */
const STALE_PAINT_MS = 5 * 60_000;

type Entry = {
  data?: unknown;
  at?: number;
  request?: Promise<unknown>;
  controller?: AbortController;
};

let identity: string | number | null = null;
let epoch = 0;
const identityListeners = new Set<() => void>();
const writeListeners = new Set<(serializedKey: string, data: unknown) => void>();
const entries = new Map<string, Entry>();

function serialize(key: ServerStateKey): string {
  return JSON.stringify(key);
}

function scopedKey(key: ServerStateKey): string {
  return `${identity ?? "anonymous"}:${serialize(key)}`;
}

/** Only the session boundary calls this. */
export function setServerStateIdentity(nextIdentity: string | number | null): void {
  if (identity === nextIdentity) return;
  identity = nextIdentity;
  epoch += 1;
  for (const entry of entries.values()) entry.controller?.abort();
  entries.clear();
  for (const listener of identityListeners) listener();
}

/** For edition switches and lifecycle changes. */
export function invalidateAllServerState(): void {
  epoch += 1;
  for (const entry of entries.values()) entry.controller?.abort();
  entries.clear();
  for (const listener of identityListeners) listener();
}

/** For `useSyncExternalStore`. */
export function serverStateEpoch(): number {
  return epoch;
}

export function subscribeServerStateEpoch(listener: () => void): () => void {
  identityListeners.add(listener);
  return () => {
    identityListeners.delete(listener);
  };
}

export function writeServerState<T>(key: ServerStateKey, data: T): void {
  const k = scopedKey(key);
  entries.get(k)?.controller?.abort();
  entries.set(k, { data, at: Date.now() });
  for (const listener of writeListeners) listener(serialize(key), data);
}

export function subscribeServerStateWrites(
  listener: (serializedKey: string, data: unknown) => void,
): () => void {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}

export function invalidateServerState(key: ServerStateKey): void {
  const entry = entries.get(scopedKey(key));
  entry?.controller?.abort();
  entries.delete(scopedKey(key));
}

/** Unlike `invalidateServerState`, data stays paintable and in-flight reads continue: for unmounted views. */
export function expireServerStatePrefix(prefix: ServerStateKey): void {
  const start = `${identity ?? "anonymous"}:${serialize(prefix).slice(0, -1)}`;
  const expired = Date.now() - DATA_TTL_MS;
  for (const [key, entry] of entries) {
    if (!key.startsWith(start)) continue;
    const next = key[start.length];
    if (next !== "," && next !== "]") continue;
    if (entry.at !== undefined && entry.at > expired) entry.at = expired;
  }
}

/** Never starts a request; callers revalidate. */
export function peekServerState<T>(key: ServerStateKey): T | undefined {
  const entry = entries.get(scopedKey(key));
  if (entry?.data === undefined || Date.now() - (entry.at ?? 0) >= STALE_PAINT_MS) return undefined;
  return entry.data as T;
}

// The epoch and entry check stops an old login or an invalidated request from winning the race.
function fetchInto<T>(
  key: ServerStateKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const keyAtStart = scopedKey(key);
  const existing = entries.get(keyAtStart);
  if (existing?.request) return existing.request as Promise<T>;

  const controller = new AbortController();
  const entry: Entry = { controller, data: existing?.data, at: existing?.at };
  const requestEpoch = epoch;
  const request = fetcher(controller.signal)
    .then((data) => {
      if (epoch === requestEpoch && entries.get(keyAtStart) === entry) {
        entry.data = data;
        entry.at = Date.now();
      }
      return data;
    })
    .finally(() => {
      if (entries.get(keyAtStart) === entry) {
        entry.request = undefined;
        entry.controller = undefined;
      }
    });
  entry.request = request;
  entries.set(keyAtStart, entry);
  return request;
}

export function readServerState<T>(
  key: ServerStateKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const existing = entries.get(scopedKey(key));
  if (existing?.data !== undefined && Date.now() - (existing.at ?? 0) < DATA_TTL_MS) {
    return Promise.resolve(existing.data as T);
  }
  return fetchInto(key, fetcher);
}

export function revalidateServerState<T>(
  key: ServerStateKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  return fetchInto(key, fetcher);
}

export function resetServerStateForTests(): void {
  for (const entry of entries.values()) entry.controller?.abort();
  entries.clear();
  identity = null;
  epoch = 0;
}
