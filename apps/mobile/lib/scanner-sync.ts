import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { SCAN_REPLAY_EXPIRED, SCANNER_REPLAY_MAX_AGE_DAYS } from "@hackos/shared/idempotency";
import { ApiError, CLOCK_SKEW_TOLERANCE_MS, getClockSkewMs } from "./api";
import { apiErrorReason, scanFailureCode } from "./api-error-reason";
import { authClient } from "./auth-client";
import { createIdempotencyKey } from "./idempotency-key";
import {
  acknowledgeScan,
  amendRejectedScan,
  applyScannerSnapshot,
  enqueueLocalScan,
  failScan,
  forgetRejectedScan,
  markScanAttempt,
  noteRetryableError,
  pendingScans,
} from "./scanner-db";
import { requestForPendingScan, requestForScanPayload } from "./scanner-model";
import { scannerFetch } from "./scanner-request";
import {
  expectSnapshot,
  forgetSnapshot,
  isExpectedSnapshot,
  type SnapshotMemo,
  snapshotFingerprint,
  unchangedSnapshot,
} from "./scanner-snapshot-memo";
import type { PendingScan, ScannerSnapshot, ScanPayload } from "./scanner-types";

interface SyncState {
  active: Promise<ScannerSyncResult> | null;
  rerunRequested: boolean;
  sessionCookie: string;
}

// A slow save must not hold the online directory hostage. Passing the limit says nothing about
// whether the save works: only its own outcome does (#2004).
const LOCAL_SAVE_GRACE_MS = 1_500;

interface LocalSave {
  memo: SnapshotMemo;
  outcome: Promise<Error | null>;
}

const activeLocalSaves = new Map<number, LocalSave>();

export interface ScannerSyncResult {
  /** The server response is authoritative, even when the local cache fails. */
  snapshot: ScannerSnapshot;
  /** A local queue/roster problem that callers may surface while using snapshot. */
  localError: Error | null;
  /** Set while the snapshot is still being saved; resolves with the failure, or null once saved. */
  pendingSave: Promise<Error | null> | null;
}

function asLocalError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error("Local scanner storage failed");
}

// A shared device can switch staff accounts while a network request is still
// running. Keep the coalescing state per owner so account B never receives
// account A's promise or causes account A's queue to replay under B's session
// (H54).
const syncStates = new Map<number, SyncState>();

export type ScannerMutationResult = {
  state: "acknowledged" | "queued";
  scanId: string;
};

/**
 * Send an operational scanner mutation while the server is reachable. SQLite
 * is a durable offline queue, not a prerequisite for an online mutation: a
 * broken local database must never prevent an accreditation from reaching the
 * authoritative API. The same idempotency key is retained if the transport
 * fails, so a later queue replay is safe even when the server processed the
 * request before the connection dropped.
 */
export async function submitScannerMutation(
  payload: ScanPayload,
  ownerUserId: number,
): Promise<ScannerMutationResult> {
  const scanId = createIdempotencyKey();
  const request = requestForScanPayload(payload, scanId);
  try {
    await scannerFetch(request.path, {
      method: request.method,
      headers: request.headers,
      body: JSON.stringify(request.body),
      sessionCookie: authClient.getCookie(),
    });
    return { state: "acknowledged", scanId };
  } catch (cause) {
    // A real 4xx response is the server's verdict (missing capability,
    // invalid badge, conflict, etc.) and must be shown immediately. Network
    // failures and 5xx responses remain retryable and go to the offline queue.
    const status = cause instanceof ApiError && Number.isFinite(cause.status) ? cause.status : 0;
    if (status >= 400 && status < 500) throw cause;
    await enqueueLocalScan(payload, ownerUserId, scanId);
    return { state: "queued", scanId };
  }
}

async function saveSnapshot(
  memo: SnapshotMemo,
  ownerUserId: number,
  previous: LocalSave | undefined,
): Promise<Error | null> {
  if (previous) {
    await previous.outcome;
    // Replaced by a newer snapshot or wiped by a sign-out while it waited its turn.
    if (!isExpectedSnapshot(ownerUserId, memo)) return null;
  }
  try {
    await applyScannerSnapshot(memo.snapshot, ownerUserId);
    memo.saved = true;
    return null;
  } catch (cause) {
    if (isExpectedSnapshot(ownerUserId, memo)) forgetSnapshot(ownerUserId);
    return asLocalError(cause);
  }
}

function startLocalSave(
  snapshot: ScannerSnapshot,
  json: string,
  ownerUserId: number,
): Promise<Error | null> {
  const active = activeLocalSaves.get(ownerUserId);
  if (active?.memo.json === json && isExpectedSnapshot(ownerUserId, active.memo)) {
    return active.outcome;
  }
  const memo = expectSnapshot(ownerUserId, json, snapshot);
  const outcome = saveSnapshot(memo, ownerUserId, active).finally(() => {
    if (activeLocalSaves.get(ownerUserId)?.memo === memo) activeLocalSaves.delete(ownerUserId);
  });
  activeLocalSaves.set(ownerUserId, { memo, outcome });
  return outcome;
}

async function waitForLocalSave(
  save: Promise<Error | null>,
): Promise<Pick<ScannerSyncResult, "localError" | "pendingSave">> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    save.then((localError) => ({ localError, pendingSave: null })),
    new Promise<{ localError: null; pendingSave: typeof save }>((resolve) => {
      timeout = setTimeout(
        () => resolve({ localError: null, pendingSave: save }),
        LOCAL_SAVE_GRACE_MS,
      );
    }),
  ]);
  clearTimeout(timeout);
  return result;
}

// #994: the server purges idempotency keys after IDEMPOTENCY_RETENTION_DAYS.
// Replaying an older scan could execute it a second time, so it is failed
// instead and stays visible for the operator to log manually.
const SCANNER_REPLAY_MAX_AGE_MS = SCANNER_REPLAY_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

function isReplayExpired(scan: PendingScan): boolean {
  const queuedAt = Date.parse(scan.createdAt);
  return Number.isFinite(queuedAt) && Date.now() - queuedAt > SCANNER_REPLAY_MAX_AGE_MS;
}

type ReplayFailure = "retryable" | "terminal";

function classifyReplayFailure(error: unknown): ReplayFailure {
  if (!(error instanceof ApiError)) return "retryable";
  if (apiErrorReason(error) === ERROR_REASONS.IDEMPOTENCY_IN_FLIGHT) {
    return "retryable";
  }
  if (
    error instanceof ApiError &&
    (error.status >= 500 || [401, 403, 408, 429].includes(error.status))
  ) {
    return "retryable";
  }
  return "terminal";
}

function isStaleCredentialRejection(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    [
      "not_found",
      "badge_revoked",
      "badge_unknown",
      "ticket_revoked",
      "badge_scan_before_assignment",
    ].includes(error.code ?? "")
  );
}

async function replay(scan: PendingScan, sessionCookie: string): Promise<void> {
  const request = requestForPendingScan(scan);
  const isDelete = request.method === "DELETE";
  const headers = isDelete
    ? Object.fromEntries(Object.entries(request.headers).filter(([key]) => key !== "content-type"))
    : request.headers;
  await scannerFetch(request.path, {
    method: request.method,
    headers,
    body: isDelete ? undefined : JSON.stringify(request.body),
    sessionCookie,
  });
}

/** An API from before the reason existed refuses a repeat with a bare 409, the only one without a code. */
function isRepeatRefusal(scan: PendingScan, error: unknown): boolean {
  return (
    apiErrorReason(error) === ERROR_REASONS.SCAN_REPEAT_UNCONFIRMED ||
    (scan.kind === "activity" &&
      error instanceof ApiError &&
      error.status === 409 &&
      error.code === undefined)
  );
}

/**
 * H25: while the person is still at the counter a repeat is the operator's decision. A scan already
 * sent once, or older than one sync interval, was served without anyone to ask.
 */
const REPEAT_DECISION_WINDOW_MS = 15_000;

function operatorCanStillDecide(scan: PendingScan): boolean {
  return scan.attempts === 0 && Date.now() - Date.parse(scan.createdAt) < REPEAT_DECISION_WINDOW_MS;
}

/**
 * What a rejected scan is resent with, or null when the rejection is final. A device clock ahead of
 * the server's shifts the logged time by the measured skew instead of discarding it. Each amendment
 * applies at most once per scan.
 */
function amendedScan(
  scan: PendingScan,
  error: unknown,
): Pick<PendingScan, "payload" | "clockCorrected"> | null {
  const { payload, clockCorrected } = scan;
  if (isRepeatRefusal(scan, error)) {
    if (payload.kind !== "activity" || payload.takenOffline || operatorCanStillDecide(scan)) {
      return null;
    }
    // allowRepeat is what an older API understands; takenOffline tells a current one nobody confirmed.
    return { payload: { ...payload, allowRepeat: true, takenOffline: true }, clockCorrected };
  }
  if (apiErrorReason(error) !== ERROR_REASONS.SCAN_TIMESTAMP_IN_FUTURE) return null;
  if (clockCorrected || !("scannedAt" in payload)) return null;
  const skewMs = getClockSkewMs();
  if (skewMs === null || Math.abs(skewMs) <= CLOCK_SKEW_TOLERANCE_MS) return null;
  return {
    payload: {
      ...payload,
      scannedAt: new Date(Date.parse(payload.scannedAt) + skewMs).toISOString(),
    },
    clockCorrected: true,
  };
}

/** Sends one scan until the server's answer is final. False stops the queue: it must be retried later. */
async function deliverScan(
  queued: PendingScan,
  ownerUserId: number,
  sessionCookie: string,
): Promise<boolean> {
  let scan = queued;
  for (;;) {
    try {
      await replay(scan, sessionCookie);
      await acknowledgeScan(scan.id, scan.payload, ownerUserId);
      return true;
    } catch (error) {
      // Auth hiccups (expired session) and throttling are NOT verdicts on the
      // scan: failing them permanently silently loses every queued meal,
      // activity and presence log until someone finds the retry button. Only
      // genuine business rejections (400/404/409…) are final.
      if (classifyReplayFailure(error) === "retryable") {
        await noteRetryableError(scan.id, scanFailureCode(error), ownerUserId);
        return false;
      }
      if (isStaleCredentialRejection(error)) {
        await forgetRejectedScan(scan.id, scanFailureCode(error), ownerUserId);
        return true;
      }
      const amended = amendedScan(scan, error);
      if (!amended) {
        const code = isRepeatRefusal(scan, error)
          ? ERROR_REASONS.SCAN_REPEAT_UNCONFIRMED
          : scanFailureCode(error);
        await failScan(scan.id, code, ownerUserId);
        return true;
      }
      await amendRejectedScan(scan.id, ownerUserId, amended);
      scan = { ...scan, ...amended, rejections: scan.rejections + 1 };
    }
  }
}

/**
 * Replays in original device order and stops after the first network error.
 * Scoped to a single owner (the currently signed-in staff member): a
 * predecessor's still-unsynced scans on this device are never replayed (and
 * would be replayed under the wrong session's authentication if they were —
 * see scanner-db.ts's per-user queue encryption/isolation).
 */
export async function replayPendingScans(
  ownerUserId: number,
  sessionCookie = authClient.getCookie(),
): Promise<void> {
  for (const scan of await pendingScans(ownerUserId, true)) {
    if (isReplayExpired(scan)) {
      await failScan(scan.id, SCAN_REPLAY_EXPIRED, ownerUserId);
      continue;
    }
    await markScanAttempt(scan.id, ownerUserId);
    if (!(await deliverScan(scan, ownerUserId, sessionCookie))) break;
  }
}

async function doSync(ownerUserId: number, sessionCookie: string): Promise<ScannerSyncResult> {
  let localError: Error | null = null;
  // Mutations go first so the replace-all snapshot reflects acknowledged
  // writes and naturally rolls back any local optimistic state rejected by
  // the server.
  try {
    await replayPendingScans(ownerUserId, sessionCookie);
  } catch (cause) {
    // A broken offline queue must not prevent a connected scanner from
    // receiving the server's current directory. Keep the local failure for
    // the UI, but continue with the authoritative read below.
    localError = asLocalError(cause);
  }
  const snapshot = await scannerFetch<ScannerSnapshot>("/api/scanner/snapshot", {
    sessionCookie,
  });
  const json = snapshotFingerprint(snapshot);
  if (localError !== null) {
    forgetSnapshot(ownerUserId);
    return { snapshot, localError, pendingSave: null };
  }
  const unchanged = unchangedSnapshot(ownerUserId, json);
  if (unchanged) return { snapshot: unchanged, localError: null, pendingSave: null };
  // Do not make the server response depend on SQLite: past the grace period the authoritative
  // snapshot is rendered and the save reports its own outcome later.
  return { snapshot, ...(await waitForLocalSave(startLocalSave(snapshot, json, ownerUserId))) };
}

/**
 * A caller that enqueues a mutation and immediately awaits this must be sure
 * that mutation gets replayed — not just see a snapshot that was already
 * in flight before the enqueue, which would silently revert their optimistic
 * local write until the next sync cycle. So a request that arrives while a
 * sync is running doesn't just piggyback on it: it marks a rerun, and the
 * shared promise only resolves once a run that started after the request has
 * completed.
 */
export function synchronizeScanner(ownerUserId: number): Promise<ScannerSyncResult> {
  const sessionCookie = authClient.getCookie();
  const state =
    syncStates.get(ownerUserId) ??
    ({ active: null, rerunRequested: false, sessionCookie } satisfies SyncState);
  state.sessionCookie = sessionCookie;
  syncStates.set(ownerUserId, state);
  if (state.active) {
    state.rerunRequested = true;
    return state.active;
  }
  let run: Promise<ScannerSyncResult>;
  run = runUntilSettled(ownerUserId, state).finally(() => {
    if (state.active === run) state.active = null;
    if (state.active === null && !state.rerunRequested) syncStates.delete(ownerUserId);
  });
  state.active = run;
  return run;
}

async function runUntilSettled(ownerUserId: number, state: SyncState): Promise<ScannerSyncResult> {
  let result: ScannerSyncResult | null = null;
  do {
    state.rerunRequested = false;
    result = await doSync(ownerUserId, state.sessionCookie);
  } while (state.rerunRequested);
  return result;
}
