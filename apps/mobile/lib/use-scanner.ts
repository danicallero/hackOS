import { useEffect, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { ApiError, getClockSkewMs } from "./api";
import { useMeContext } from "./me-context";
import {
  deleteScan,
  getScannerMeta,
  pendingScans,
  retryFailedScans,
  retryScan,
  syncErrorHistory,
} from "./scanner-db";
import { synchronizeScanner } from "./scanner-sync";
import type { PendingScan, ScannerSnapshot, ScannerSyncErrorEntry } from "./scanner-types";

/** Sync stopped retrying automatically after this many straight failures. */
const MAX_AUTO_RETRIES = 3;
/**
 * Status codes that are NOT a verdict on the request itself (expired
 * session, request already in flight, rate limiting) — see the matching
 * list in scanner-sync.ts's replayPendingScans. Everything else in the 4xx
 * range is the server rejecting the sync outright (e.g. a conflict), and
 * retrying it unchanged on the next 15s tick would just reproduce it.
 */
const TRANSIENT_STATUSES = [401, 403, 408, 429];

export interface ScannerSyncError {
  message: string;
  conflict: boolean;
  /** The HTTP status that produced the error, when an API response did. */
  status: number | null;
}

/**
 * A sync error that is specifically an HTTP 409 conflict (two devices/operators
 * made conflicting edits). Only this case keeps the "server rejected the sync"
 * banner with its manual-retry action; everything else — the network being
 * down, a timeout, or any other server status — degrades to cached on-device
 * data behind the offline banner instead.
 */
export function isSyncConflict(error: ScannerSyncError): boolean {
  return error.conflict && error.status === 409;
}

/**
 * Keeps Retry for a refused sync: automatic sync stays paused until one succeeds, and the refusal
 * can clear on the server without editing anything here (H25).
 */
export function retriableSyncFailure(error: ScannerSyncError): Error {
  return new Error(error.message);
}

interface ScannerSyncSnapshot {
  syncing: boolean;
  lastSync: string | null;
  queue: PendingScan[];
  errorHistory: ScannerSyncErrorEntry[];
  error: ScannerSyncError | null;
  autoRetryPaused: boolean;
  serverSnapshot: ScannerSnapshot | null;
  localError: Error | null;
  clockSkewMs: number | null;
}

function asLocalError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error("Local scanner storage failed");
}

function initialSnapshot(): ScannerSyncSnapshot {
  return {
    syncing: false,
    lastSync: null,
    queue: [],
    errorHistory: [],
    error: null,
    autoRetryPaused: false,
    serverSnapshot: null,
    localError: null,
    clockSkewMs: null,
  };
}

/**
 * One store per signed-in staff member backs every mounted `useScannerSync()`, so N mounted screens
 * share one timer, AppState listener, snapshot fetch and replace-all write per tick.
 */
class ScannerSyncStore {
  private readonly ownerUserId: number;
  private state: ScannerSyncSnapshot = initialSnapshot();
  private readonly listeners = new Set<() => void>();
  private refCount = 0;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private appStateSubscription: { remove(): void } | null = null;
  private consecutiveFailures = 0;
  // Read by the interval/AppState listener only — a manual retry (calling
  // `sync()` directly, e.g. from a "retry" button) always goes through
  // regardless of this flag.
  private autoRetryPaused = false;
  private pendingSave: Promise<Error | null> | null = null;

  constructor(ownerUserId: number) {
    this.ownerUserId = ownerUserId;
  }

  private setState(patch: Partial<ScannerSyncSnapshot>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  getSnapshot = (): ScannerSyncSnapshot => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  refreshLocal = async (): Promise<void> => {
    try {
      const [meta, scans, errors] = await Promise.all([
        getScannerMeta(this.ownerUserId),
        pendingScans(this.ownerUserId),
        syncErrorHistory(this.ownerUserId),
      ]);
      this.setState({ lastSync: meta.lastSync, queue: scans, errorHistory: errors });
    } catch (cause) {
      if (this.state.localError === null) this.setState({ localError: asLocalError(cause) });
    }
  };

  sync = async (): Promise<ScannerSnapshot | undefined> => {
    this.setState({ syncing: true });
    try {
      const result = await synchronizeScanner(this.ownerUserId);
      this.consecutiveFailures = 0;
      this.autoRetryPaused = false;
      this.setState({
        serverSnapshot: result.snapshot,
        // A save still running has not failed: what was known before it stands until it ends.
        localError: result.pendingSave ? this.state.localError : result.localError,
        error: null,
        autoRetryPaused: false,
      });
      this.followSave(result.pendingSave);
      return result.snapshot;
    } catch (cause) {
      const conflict =
        cause instanceof ApiError &&
        cause.status >= 400 &&
        cause.status < 500 &&
        !TRANSIENT_STATUSES.includes(cause.status);
      this.consecutiveFailures += 1;
      if (conflict || this.consecutiveFailures >= MAX_AUTO_RETRIES) {
        this.autoRetryPaused = true;
        this.setState({ autoRetryPaused: true });
      }
      this.setState({
        error: {
          message: cause instanceof Error ? cause.message : "Sync failed",
          conflict,
          status: cause instanceof ApiError ? cause.status : null,
        },
      });
    } finally {
      // A locked or corrupt backup must not keep a successful server sync loading.
      void this.refreshLocal();
      this.setState({ clockSkewMs: getClockSkewMs(), syncing: false });
    }
  };

  private followSave(save: Promise<Error | null> | null) {
    if (save === this.pendingSave) return;
    this.pendingSave = save;
    void save?.then((localError) => {
      if (this.pendingSave !== save) return;
      this.pendingSave = null;
      this.setState({ localError });
      void this.refreshLocal();
    });
  }

  retryFailed = async (): Promise<void> => {
    await retryFailedScans(this.ownerUserId);
    await this.sync();
  };

  retryOne = async (id: string): Promise<void> => {
    await retryScan(id, this.ownerUserId);
    await this.sync();
  };

  /**
   * Manual, one-at-a-time discard for a scan the operator has given up
   * retrying (typically after logging it by hand in the web admin panel).
   * Never invoked automatically — there is no attempt-count threshold that
   * deletes a scan on its own, since a queued scan is the only record of
   * that transaction until it's acknowledged by the server.
   */
  discardScan = async (id: string): Promise<void> => {
    await deleteScan(id, this.ownerUserId);
    await this.refreshLocal();
  };

  acquire(): () => void {
    this.refCount += 1;
    if (this.refCount === 1) this.start();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.release();
    };
  }

  private release() {
    this.refCount -= 1;
    if (this.refCount <= 0) {
      this.stop();
      // Drop the store once nothing observes this operator anymore (e.g.
      // sign-out, or navigating away from every scanner-related screen) so a
      // shared device cycling through many staff members over an event
      // doesn't accumulate one store per user for its whole lifetime.
      if (stores.get(this.ownerUserId) === this) stores.delete(this.ownerUserId);
    }
  }

  private start() {
    // Do not let a broken local backup prevent the first online snapshot.
    // `sync` fetches the server directory and publishes it independently.
    void this.refreshLocal();
    void this.sync().catch(() => undefined);
    this.intervalHandle = setInterval(() => {
      // Pausing auto-retry only skips the network attempt — local state
      // (the queue, including scans enqueued from another screen sharing
      // this same store) still needs to keep refreshing, or a paused screen
      // goes stale and stops showing newly queued scans at all until a
      // manual retry.
      if (this.autoRetryPaused) void this.refreshLocal();
      else void this.sync();
    }, 15_000);
    this.appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      if (this.autoRetryPaused) void this.refreshLocal();
      else void this.sync();
    });
  }

  private stop() {
    if (this.intervalHandle !== null) clearInterval(this.intervalHandle);
    this.appStateSubscription?.remove();
    this.intervalHandle = null;
    this.appStateSubscription = null;
  }
}

const stores = new Map<number, ScannerSyncStore>();

function getStore(ownerUserId: number): ScannerSyncStore {
  let store = stores.get(ownerUserId);
  if (!store) {
    store = new ScannerSyncStore(ownerUserId);
    stores.set(ownerUserId, store);
  }
  return store;
}

const EMPTY_SNAPSHOT = initialSnapshot();
const noSubscribe = () => () => {};
const getEmptySnapshot = () => EMPTY_SNAPSHOT;

/**
 * Scoped to the signed-in staff member (`me.id`): a predecessor's unsynced scans on a shared device
 * are never visible.
 */
export function useScannerSync() {
  const { me } = useMeContext();
  const ownerUserId = me?.id ?? null;
  const store = useMemo(() => (ownerUserId === null ? null : getStore(ownerUserId)), [ownerUserId]);

  const state = useSyncExternalStore(
    store?.subscribe ?? noSubscribe,
    store?.getSnapshot ?? getEmptySnapshot,
  );

  useEffect(() => {
    if (!store) return;
    return store.acquire();
  }, [store]);

  // Memoized so callers passing these fields down to memoized children (or
  // into effect/callback dependency arrays) don't see a new object — and
  // therefore new fallback no-op functions below — on every unrelated
  // re-render of the calling component.
  return useMemo(
    () => ({
      ...state,
      sync: store?.sync ?? (async () => {}),
      retryFailed: store?.retryFailed ?? (async () => {}),
      retryOne: store?.retryOne ?? (async (_id: string) => {}),
      discardScan: store?.discardScan ?? (async (_id: string) => {}),
      refreshLocal: store?.refreshLocal ?? (async () => {}),
    }),
    [state, store],
  );
}
