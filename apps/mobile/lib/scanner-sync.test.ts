import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { SCAN_REPLAY_EXPIRED, SCANNER_REPLAY_MAX_AGE_DAYS } from "@hackos/shared/idempotency";

jest.mock("./api", () => ({
  apiFetch: jest.fn(),
  getClockSkewMs: jest.fn(() => null),
  CLOCK_SKEW_TOLERANCE_MS: 60_000,
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    details?: unknown;
    constructor(status: number, code: string, message: string, details?: unknown) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

jest.mock("./auth-client", () => ({
  authClient: { getCookie: jest.fn(() => "session=staff-a") },
}));

jest.mock("./scanner-db", () => ({
  acknowledgeScan: jest.fn(),
  amendRejectedScan: jest.fn(),
  applyScannerSnapshot: jest.fn(),
  forgetRejectedScan: jest.fn(),
  enqueueLocalScan: jest.fn(),
  failScan: jest.fn(),
  markScanAttempt: jest.fn(),
  noteRetryableError: jest.fn(),
  pendingScans: jest.fn(),
}));

import { ApiError, apiFetch, getClockSkewMs } from "./api";
import { authClient } from "./auth-client";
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
import { forgetSnapshot } from "./scanner-snapshot-memo";
import { submitScannerMutation, synchronizeScanner } from "./scanner-sync";
import type { PendingScan, ScanPayload } from "./scanner-types";

const mockApiFetch = apiFetch as jest.Mock;
const mockPendingScans = pendingScans as jest.Mock;
const mockApplySnapshot = applyScannerSnapshot as jest.Mock;
const mockMarkAttempt = markScanAttempt as jest.Mock;
const mockFailScan = failScan as jest.Mock;
const mockNoteRetryable = noteRetryableError as jest.Mock;
const mockGetClockSkewMs = getClockSkewMs as jest.Mock;
const mockAmendRejectedScan = amendRejectedScan as jest.Mock;
const mockAcknowledgeScan = acknowledgeScan as jest.Mock;
const mockForgetScan = forgetRejectedScan as jest.Mock;
const mockEnqueueLocalScan = enqueueLocalScan as jest.Mock;
const mockGetCookie = authClient.getCookie as jest.Mock;
const OWNER_USER_ID = 42;
// Fixture scans are queued at 2026-01-01; "now" is one day later.
const NOW = Date.parse("2026-01-02T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
// The mocked ApiError constructor is (status, code, message, details).
const apiError = (status: number, message: string, code = "error", reason?: string) =>
  new (
    ApiError as unknown as new (
      status: number,
      code: string,
      message: string,
      details?: unknown,
    ) => Error
  )(status, code, message, reason ? { code: reason } : undefined);
const futureTimestampError = () =>
  apiError(400, "reworded", "bad_request", ERROR_REASONS.SCAN_TIMESTAMP_IN_FUTURE);

function badgeRemoval(id: string): PendingScan {
  return {
    id,
    kind: "badge_removal",
    payload: { kind: "badge_removal", userId: 1, currentBadgeId: "B-1", reason: "test" },
    status: "pending",
    attempts: 0,
    lastError: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    acknowledgedAt: null,
    clockCorrected: false,
    rejections: 0,
  };
}

function presenceScan(id: string, scannedAt = "2026-01-01T00:00:00.000Z"): PendingScan {
  return {
    id,
    kind: "presence",
    payload: { kind: "presence", badgeId: "B-1", direction: "in", scannedAt },
    status: "pending",
    attempts: 0,
    lastError: null,
    createdAt: scannedAt,
    acknowledgedAt: null,
    clockCorrected: false,
    rejections: 0,
  };
}

function mealScan(id: string, overrides: Partial<PendingScan> = {}): PendingScan {
  return {
    ...presenceScan(id),
    kind: "activity",
    payload: {
      kind: "activity",
      activityId: 7,
      badgeId: "B-1",
      allowRepeat: false,
      deviceId: "device-a",
      scannedAt: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

const repeatError = () =>
  apiError(409, "reworded", "conflict", ERROR_REASONS.SCAN_REPEAT_UNCONFIRMED);
const bareConflict = () =>
  new (ApiError as unknown as new (status: number, code: undefined, message: string) => Error)(
    409,
    undefined,
    "Already served",
  );
const emptySnapshot = { generatedAt: "t0", people: [], activities: [], activityStates: [] };

function sentScans() {
  return mockApiFetch.mock.calls
    .filter(([path]) => path !== "/api/scanner/snapshot")
    .map(([, init]) => ({
      key: init.headers["idempotency-key"] as string,
      body: JSON.parse(init.body) as Record<string, unknown>,
    }));
}

describe("synchronizeScanner", () => {
  beforeEach(() => {
    forgetSnapshot();
    mockApiFetch.mockReset();
    mockPendingScans.mockReset();
    mockApplySnapshot.mockReset().mockResolvedValue(undefined);
    mockFailScan.mockReset();
    mockNoteRetryable.mockReset();
    mockGetClockSkewMs.mockReset().mockReturnValue(null);
    mockAmendRejectedScan.mockReset().mockResolvedValue(undefined);
    mockAcknowledgeScan.mockReset();
    mockForgetScan.mockReset();
    mockEnqueueLocalScan.mockReset();
    mockGetCookie.mockReset().mockReturnValue("session=staff-a");
    jest.spyOn(Date, "now").mockReturnValue(NOW);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("queues a stalled badge assignment with its original idempotency key (H22)", async () => {
    jest.useFakeTimers();
    mockApiFetch.mockImplementation(() => new Promise(() => {}));
    const payload: ScanPayload = {
      kind: "accreditation_user",
      userId: 7,
      badgeId: "B-7",
      method: "manual",
    };
    try {
      const submission = submitScannerMutation(payload, OWNER_USER_ID);
      await jest.advanceTimersByTimeAsync(5_000);
      const result = await submission;
      expect(result.state).toBe("queued");
      expect(mockEnqueueLocalScan).toHaveBeenCalledWith(payload, OWNER_USER_ID, result.scanId);
      expect(mockApiFetch.mock.calls[0][1].headers["idempotency-key"]).toBe(result.scanId);
    } finally {
      jest.useRealTimers();
    }
  });

  it("sends an online badge assignment without touching SQLite first", async () => {
    const payload: ScanPayload = {
      kind: "accreditation_user",
      userId: 7,
      badgeId: "BADGE-7",
      method: "manual",
    };
    mockApiFetch.mockResolvedValue({ badgeId: "BADGE-7" });

    const result = await submitScannerMutation(payload, OWNER_USER_ID);

    expect(result.state).toBe("acknowledged");
    expect(mockApiFetch).toHaveBeenCalledWith(
      "/api/accreditation/check-in-user",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ userId: 7, badgeId: "BADGE-7", method: "manual" }),
        sessionCookie: "session=staff-a",
        headers: expect.objectContaining({
          "content-type": "application/json",
          "idempotency-key": expect.any(String),
        }),
      }),
    );
    expect(mockEnqueueLocalScan).not.toHaveBeenCalled();
  });

  it("queues the same idempotent badge assignment when the transport is offline", async () => {
    const payload: ScanPayload = {
      kind: "accreditation_user",
      userId: 7,
      badgeId: "BADGE-7",
      method: "manual",
    };
    mockApiFetch.mockRejectedValueOnce(new TypeError("Network request failed"));
    mockEnqueueLocalScan.mockResolvedValue("queued");

    const result = await submitScannerMutation(payload, OWNER_USER_ID);
    const request = mockApiFetch.mock.calls[0]?.[1] as { headers: Record<string, string> };

    expect(result.state).toBe("queued");
    expect(mockEnqueueLocalScan).toHaveBeenCalledWith(
      payload,
      OWNER_USER_ID,
      request.headers["idempotency-key"],
    );
  });

  it("does not hide a server-side badge rejection in the offline queue", async () => {
    const payload: ScanPayload = {
      kind: "accreditation_user",
      userId: 7,
      badgeId: "BADGE-7",
      method: "manual",
    };
    mockApiFetch.mockRejectedValueOnce(apiError(409, "Badge already assigned"));

    await expect(submitScannerMutation(payload, OWNER_USER_ID)).rejects.toThrow(
      "Badge already assigned",
    );
    expect(mockEnqueueLocalScan).not.toHaveBeenCalled();
  });

  it("returns the online snapshot when its SQLite cache write fails", async () => {
    const snapshot = { generatedAt: "t0", people: [], activities: [], activityStates: [] };
    mockPendingScans.mockResolvedValue([]);
    mockApiFetch.mockResolvedValue(snapshot);
    mockApplySnapshot.mockRejectedValueOnce(new Error("SQLite unavailable"));

    await expect(synchronizeScanner(OWNER_USER_ID)).resolves.toEqual({
      snapshot,
      localError: expect.objectContaining({ message: "SQLite unavailable" }),
      pendingSave: null,
    });
  });

  describe("a save slower than the grace period (#2004)", () => {
    const roster = (userId: number) => ({ ...emptySnapshot, people: [{ userId }] });
    let saves: { resolve: () => void; reject: (cause: Error) => void }[];

    beforeEach(() => {
      jest.useFakeTimers();
      saves = [];
      mockPendingScans.mockResolvedValue([]);
      mockApplySnapshot.mockImplementation(
        () => new Promise<void>((resolve, reject) => saves.push({ resolve, reject })),
      );
    });
    afterEach(() => jest.useRealTimers());

    async function syncPastGrace(snapshot: unknown) {
      mockApiFetch.mockResolvedValueOnce(snapshot);
      const sync = synchronizeScanner(OWNER_USER_ID);
      await jest.advanceTimersByTimeAsync(1_500);
      return sync;
    }

    it("is pending, not failed, and is not written again once it ends", async () => {
      const slow = await syncPastGrace(roster(1));
      expect(slow.localError).toBeNull();
      expect(slow.pendingSave).not.toBeNull();

      saves[0].resolve();
      await expect(slow.pendingSave).resolves.toBeNull();

      const next = await syncPastGrace(roster(1));
      expect(next).toEqual({ snapshot: roster(1), localError: null, pendingSave: null });
      expect(mockApplySnapshot).toHaveBeenCalledTimes(1);
    });

    it("reports a failure that arrives late and writes the next snapshot", async () => {
      const slow = await syncPastGrace(roster(1));
      saves[0].reject(new Error("disk full"));
      await expect(slow.pendingSave).resolves.toMatchObject({ message: "disk full" });

      await syncPastGrace(roster(1));
      expect(mockApplySnapshot).toHaveBeenCalledTimes(2);
      saves[1].resolve();
      await jest.advanceTimersByTimeAsync(0);
    });

    it("saves only the newest of the snapshots that arrived meanwhile", async () => {
      await syncPastGrace(roster(1));
      await syncPastGrace(roster(2));
      const newest = await syncPastGrace(roster(3));
      expect(mockApplySnapshot).toHaveBeenCalledTimes(1);

      saves[0].resolve();
      await jest.advanceTimersByTimeAsync(0);
      expect(mockApplySnapshot).toHaveBeenCalledTimes(2);
      expect(mockApplySnapshot).toHaveBeenLastCalledWith(roster(3), OWNER_USER_ID);
      saves[1].resolve();
      await expect(newest.pendingSave).resolves.toBeNull();
    });

    it("saves again after a sign-out wiped the roster during the save", async () => {
      await syncPastGrace(roster(1));
      forgetSnapshot(OWNER_USER_ID);
      const afterSignIn = await syncPastGrace(roster(1));
      saves[0].resolve();
      await jest.advanceTimersByTimeAsync(0);
      expect(mockApplySnapshot).toHaveBeenCalledTimes(2);
      saves[1].resolve();
      await expect(afterSignIn.pendingSave).resolves.toBeNull();
    });
  });

  it("keeps an in-flight replay bound to the session that started it", async () => {
    const firstScan = badgeRemoval("scan-a");
    const requests: { path: string; sessionCookie: string | undefined }[] = [];
    let releaseFirstReplay!: () => void;
    const firstReplayGate = new Promise<void>((resolve) => {
      releaseFirstReplay = resolve;
    });
    let firstRequestStarted!: () => void;
    const firstRequest = new Promise<void>((resolve) => {
      firstRequestStarted = resolve;
    });

    mockPendingScans.mockImplementation(async (ownerUserId: number) =>
      ownerUserId === OWNER_USER_ID ? [firstScan] : [],
    );
    mockApiFetch.mockImplementation(async (path: string, init?: { sessionCookie?: string }) => {
      requests.push({ path, sessionCookie: init?.sessionCookie });
      if (requests.length === 1) {
        firstRequestStarted();
        await firstReplayGate;
      }
      return path === "/api/scanner/snapshot"
        ? { generatedAt: "t0", people: [], activities: [], activityStates: [] }
        : {};
    });

    const firstSync = synchronizeScanner(OWNER_USER_ID);
    await firstRequest;

    // A different staff member signs in while staff A's network request is
    // still suspended. Their sync must use B's queue and session, while the
    // already-started A request remains pinned to A's captured cookie.
    mockGetCookie.mockReturnValue("session=staff-b");
    const secondSync = synchronizeScanner(7);
    await secondSync;

    releaseFirstReplay();
    await firstSync;

    expect(requests).toEqual([
      { path: "/api/accreditation/remove", sessionCookie: "session=staff-a" },
      { path: "/api/scanner/snapshot", sessionCookie: "session=staff-b" },
      { path: "/api/scanner/snapshot", sessionCookie: "session=staff-a" },
    ]);
  });

  it("keeps concurrent roster writes partitioned by owner", async () => {
    const ownerB = 7;
    const snapshotA = { generatedAt: "a", people: [], activities: [], activityStates: [] };
    const snapshotB = { generatedAt: "b", people: [], activities: [], activityStates: [] };
    let releaseA!: () => void;
    const writeAGate = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    mockPendingScans.mockResolvedValue([]);
    mockApiFetch.mockResolvedValueOnce(snapshotA).mockResolvedValueOnce(snapshotB);
    mockApplySnapshot.mockImplementation(async (_snapshot: unknown, ownerUserId: number) => {
      if (ownerUserId === OWNER_USER_ID) await writeAGate;
    });

    const syncA = synchronizeScanner(OWNER_USER_ID);
    for (let index = 0; index < 5; index += 1) await Promise.resolve();
    const syncB = synchronizeScanner(ownerB);
    for (let index = 0; index < 5; index += 1) await Promise.resolve();

    expect(mockApplySnapshot).toHaveBeenCalledWith(snapshotA, OWNER_USER_ID);
    expect(mockApplySnapshot).toHaveBeenCalledWith(snapshotB, ownerB);
    releaseA();
    await Promise.all([syncA, syncB]);
    expect(mockApplySnapshot).toHaveBeenCalledTimes(2);
  });

  it("reruns for a caller who enqueues while a sync is already in flight", async () => {
    // First run sees no pending scans and resolves its /api/scanner/snapshot
    // fetch only once released, so we can enqueue a scan in the meantime
    // (mirroring an offline-first mutation racing the 15s background sync).
    let releaseFirstSnapshot!: () => void;
    const firstSnapshotGate = new Promise<void>((resolve) => {
      releaseFirstSnapshot = resolve;
    });

    mockPendingScans.mockResolvedValueOnce([]).mockResolvedValueOnce([badgeRemoval("scan-1")]);
    mockApiFetch.mockImplementationOnce(async () => {
      await firstSnapshotGate;
      return { generatedAt: "t0", people: [], activities: [], activityStates: [] };
    });

    const firstSync = synchronizeScanner(OWNER_USER_ID);

    // Caller enqueues a mutation and asks to sync while the first run's
    // snapshot fetch is still pending.
    const secondSync = synchronizeScanner(OWNER_USER_ID);

    releaseFirstSnapshot();
    // The replay for scan-1 (POST /api/accreditation/remove), then a second
    // snapshot fetch for the rerun.
    mockApiFetch.mockResolvedValueOnce({}).mockResolvedValueOnce({
      generatedAt: "t1",
      people: [{ id: 1 }],
      activities: [],
      activityStates: [],
    });

    await Promise.all([firstSync, secondSync]);

    // Both callers' promises only resolve once the rerun (which replays
    // scan-1) has completed.
    expect(mockApiFetch).toHaveBeenCalledWith(
      "/api/accreditation/remove",
      expect.objectContaining({ method: "POST" }),
    );
    expect(mockApplySnapshot).toHaveBeenCalledTimes(2);
  });

  it("keeps scans queued through auth errors instead of failing them permanently", async () => {
    // An expired scanner session must never be a verdict on the scan itself:
    // failing it permanently silently loses the log (H24/H25/H26).
    mockPendingScans.mockResolvedValue([badgeRemoval("scan-1"), badgeRemoval("scan-2")]);
    mockApiFetch
      .mockRejectedValueOnce(apiError(401, "Unauthorized"))
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockFailScan).not.toHaveBeenCalled();
    expect(mockNoteRetryable).toHaveBeenCalledWith("scan-1", "http_401", OWNER_USER_ID);
    // The loop breaks: scan-2 is never attempted against a broken session.
    expect(mockApiFetch).not.toHaveBeenCalledWith(
      "/api/accreditation/remove",
      expect.objectContaining({ body: expect.stringContaining("scan-2") }),
    );
  });

  it("counts the attempt before sending, so a lost answer is known about next time (H25)", async () => {
    mockPendingScans.mockResolvedValue([badgeRemoval("scan-1")]);
    mockApiFetch.mockRejectedValueOnce(new TypeError("Network request failed"));
    mockApiFetch.mockResolvedValueOnce({
      generatedAt: "t0",
      people: [],
      activities: [],
      activityStates: [],
    });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockMarkAttempt).toHaveBeenCalledWith("scan-1", OWNER_USER_ID);
    expect(mockMarkAttempt.mock.invocationCallOrder[0]).toBeLessThan(
      mockApiFetch.mock.invocationCallOrder[0],
    );
  });

  it("replays a scan at the replay-age limit and fails one past it without sending (#994)", async () => {
    const queuedAt = Date.parse("2026-01-01T00:00:00.000Z");
    const maxAgeMs = SCANNER_REPLAY_MAX_AGE_DAYS * DAY_MS;
    mockPendingScans.mockResolvedValue([badgeRemoval("scan-1")]);
    mockApiFetch.mockResolvedValue({
      generatedAt: "t0",
      people: [],
      activities: [],
      activityStates: [],
    });

    (Date.now as jest.Mock).mockReturnValue(queuedAt + maxAgeMs);
    await synchronizeScanner(OWNER_USER_ID);
    expect(mockApiFetch).toHaveBeenCalledWith("/api/accreditation/remove", expect.anything());
    expect(mockAcknowledgeScan).toHaveBeenCalledWith("scan-1", expect.anything(), OWNER_USER_ID);
    expect(mockFailScan).not.toHaveBeenCalled();

    mockApiFetch.mockClear();
    mockAcknowledgeScan.mockClear();
    (Date.now as jest.Mock).mockReturnValue(queuedAt + maxAgeMs + 1);
    await synchronizeScanner(OWNER_USER_ID);
    expect(mockApiFetch).not.toHaveBeenCalledWith("/api/accreditation/remove", expect.anything());
    expect(mockAcknowledgeScan).not.toHaveBeenCalled();
    expect(mockFailScan).toHaveBeenCalledWith("scan-1", SCAN_REPLAY_EXPIRED, OWNER_USER_ID);
  });

  it("fails a scan permanently on a business rejection and continues the queue", async () => {
    mockPendingScans.mockResolvedValue([badgeRemoval("scan-1"), badgeRemoval("scan-2")]);
    mockApiFetch
      .mockRejectedValueOnce(apiError(409, "No badge to remove"))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockFailScan).toHaveBeenCalledWith("scan-1", "http_409", OWNER_USER_ID);
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
  });

  it("drops a queued scan for a credential revoked while the device was offline", async () => {
    mockPendingScans.mockResolvedValue([badgeRemoval("scan-revoked")]);
    mockApiFetch
      .mockRejectedValueOnce(apiError(409, "This ticket has been revoked", "ticket_revoked"))
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockForgetScan).toHaveBeenCalledWith("scan-revoked", "ticket_revoked", OWNER_USER_ID);
    expect(mockFailScan).not.toHaveBeenCalled();
  });

  it("drops a queued scan when anonymization makes its badge unknown", async () => {
    mockPendingScans.mockResolvedValue([presenceScan("scan-anonymized")]);
    mockApiFetch
      .mockRejectedValueOnce(apiError(409, "Badge not found", "badge_unknown"))
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockForgetScan).toHaveBeenCalledWith("scan-anonymized", "badge_unknown", OWNER_USER_ID);
    expect(mockFailScan).not.toHaveBeenCalled();
  });

  it("drops a queued scan recorded before a badge replacement", async () => {
    mockPendingScans.mockResolvedValue([presenceScan("scan-before-replacement")]);
    mockApiFetch
      .mockRejectedValueOnce(
        apiError(
          409,
          "Offline scan predates the current badge assignment",
          "badge_scan_before_assignment",
        ),
      )
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockForgetScan).toHaveBeenCalledWith(
      "scan-before-replacement",
      "badge_scan_before_assignment",
      OWNER_USER_ID,
    );
    expect(mockFailScan).not.toHaveBeenCalled();
  });

  it("corrects a timestamp rejected as future by the measured clock skew and retries once", async () => {
    // Device clock is 5 minutes ahead of the server's.
    mockGetClockSkewMs.mockReturnValue(-5 * 60_000);
    const scan = presenceScan("scan-1", "2026-01-01T00:05:00.000Z");
    mockPendingScans.mockResolvedValue([scan]);
    mockApiFetch
      .mockRejectedValueOnce(futureTimestampError())
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockAmendRejectedScan).toHaveBeenCalledWith("scan-1", OWNER_USER_ID, {
      payload: expect.objectContaining({ scannedAt: "2026-01-01T00:00:00.000Z" }),
      clockCorrected: true,
    });
    // The server answers the original key with the stored 400, whatever the body says.
    expect(sentScans().map(({ key }) => key)).toEqual(["scan-1", "scan-1:1"]);
    expect(mockFailScan).not.toHaveBeenCalled();
    expect(mockAcknowledgeScan).toHaveBeenCalled();
  });

  it("classifies a corrected terminal rejection as final instead of leaving it pending", async () => {
    mockGetClockSkewMs.mockReturnValue(-5 * 60_000);
    const scan = presenceScan("scan-terminal", "2026-01-01T00:05:00.000Z");
    mockPendingScans.mockResolvedValue([scan]);
    mockApiFetch
      .mockRejectedValueOnce(futureTimestampError())
      .mockRejectedValueOnce(apiError(409, "No badge to remove"))
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockAmendRejectedScan).toHaveBeenCalledTimes(1);
    expect(mockFailScan).toHaveBeenCalledWith("scan-terminal", "http_409", OWNER_USER_ID);
    expect(mockNoteRetryable).not.toHaveBeenCalled();
  });

  it("stops after a corrected retryable failure and keeps the scan retryable", async () => {
    mockGetClockSkewMs.mockReturnValue(-5 * 60_000);
    const scan = presenceScan("scan-transient", "2026-01-01T00:05:00.000Z");
    mockPendingScans.mockResolvedValue([scan]);
    mockApiFetch
      .mockRejectedValueOnce(futureTimestampError())
      .mockRejectedValueOnce(apiError(503, "Service unavailable"))
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockNoteRetryable).toHaveBeenCalledWith("scan-transient", "http_503", OWNER_USER_ID);
    expect(mockFailScan).not.toHaveBeenCalled();
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
  });

  it("keeps a scan retryable when the idempotency 409 is in flight, whatever the message says", async () => {
    mockPendingScans.mockResolvedValue([presenceScan("scan-1")]);
    mockApiFetch
      .mockRejectedValueOnce(
        apiError(409, "reworded", "conflict", ERROR_REASONS.IDEMPOTENCY_IN_FLIGHT),
      )
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockFailScan).not.toHaveBeenCalled();
    expect(mockNoteRetryable).toHaveBeenCalledWith(
      "scan-1",
      "idempotency_in_flight",
      OWNER_USER_ID,
    );
  });

  it("fails a scan permanently if it's still rejected as future after a clock-skew correction", async () => {
    mockGetClockSkewMs.mockReturnValue(-5 * 60_000);
    const scan = { ...presenceScan("scan-1"), clockCorrected: true };
    mockPendingScans.mockResolvedValue([scan]);
    mockApiFetch
      .mockRejectedValueOnce(futureTimestampError())
      .mockResolvedValueOnce({ generatedAt: "t0", people: [], activities: [], activityStates: [] });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockAmendRejectedScan).not.toHaveBeenCalled();
    expect(mockFailScan).toHaveBeenCalledWith("scan-1", "scan_timestamp_in_future", OWNER_USER_ID);
  });

  it("records a serving given offline that another device had already registered (H25)", async () => {
    mockPendingScans.mockResolvedValue([mealScan("scan-1"), mealScan("scan-2")]);
    mockApiFetch
      .mockRejectedValueOnce(repeatError())
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(sentScans()).toMatchObject([
      { key: "scan-1", body: { allowRepeat: false, clientScanId: "scan-1", deviceId: "device-a" } },
      { key: "scan-1:1", body: { allowRepeat: true, takenOffline: true, clientScanId: "scan-1" } },
      { key: "scan-2" },
    ]);
    expect(sentScans()[0]?.body).not.toHaveProperty("takenOffline");
    expect(mockAcknowledgeScan).toHaveBeenCalledTimes(2);
    expect(mockFailScan).not.toHaveBeenCalled();
  });

  it("records it on an API from before the repeat reason existed", async () => {
    mockPendingScans.mockResolvedValue([mealScan("scan-1")]);
    mockApiFetch
      .mockRejectedValueOnce(bareConflict())
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    // An older API ignores takenOffline, so the resend must carry allowRepeat.
    expect(sentScans()[1]).toMatchObject({ key: "scan-1:1", body: { allowRepeat: true } });
    expect(mockAcknowledgeScan).toHaveBeenCalledTimes(1);
  });

  it("asks the operator about a recent repeat on that API too", async () => {
    mockPendingScans.mockResolvedValue([
      mealScan("scan-1", { createdAt: new Date(NOW - 1_000).toISOString() }),
    ]);
    mockApiFetch.mockRejectedValueOnce(bareConflict()).mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockFailScan).toHaveBeenCalledWith("scan-1", "scan_repeat_unconfirmed", OWNER_USER_ID);
  });

  it("does not take another 409 for a repeat", async () => {
    mockPendingScans.mockResolvedValue([mealScan("scan-1")]);
    mockApiFetch
      .mockRejectedValueOnce(
        apiError(409, "x", "badge_owner_mismatch", ERROR_REASONS.BADGE_OWNER_MISMATCH),
      )
      .mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockAmendRejectedScan).not.toHaveBeenCalled();
    expect(mockFailScan).toHaveBeenCalledWith("scan-1", "badge_owner_mismatch", OWNER_USER_ID);
  });

  it("leaves a repeat found while the person is at the counter to the operator (H25)", async () => {
    mockPendingScans.mockResolvedValue([
      mealScan("scan-1", { createdAt: new Date(NOW - 1_000).toISOString() }),
    ]);
    mockApiFetch.mockRejectedValueOnce(repeatError()).mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockFailScan).toHaveBeenCalledWith("scan-1", "scan_repeat_unconfirmed", OWNER_USER_ID);
    expect(mockAmendRejectedScan).not.toHaveBeenCalled();
  });

  it("records a recent repeat whose first attempt never got an answer", async () => {
    mockPendingScans.mockResolvedValue([
      mealScan("scan-1", { attempts: 1, createdAt: new Date(NOW - 1_000).toISOString() }),
    ]);
    mockApiFetch
      .mockRejectedValueOnce(repeatError())
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockAcknowledgeScan).toHaveBeenCalledTimes(1);
  });

  it("corrects the clock and then records the repeat of the same scan", async () => {
    mockGetClockSkewMs.mockReturnValue(-5 * 60_000);
    mockPendingScans.mockResolvedValue([mealScan("scan-1")]);
    mockApiFetch
      .mockRejectedValueOnce(futureTimestampError())
      .mockRejectedValueOnce(repeatError())
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(sentScans()[2]).toMatchObject({
      key: "scan-1:2",
      body: { takenOffline: true, scannedAt: "2025-12-31T23:55:00.000Z" },
    });
    expect(mockAcknowledgeScan).toHaveBeenCalledTimes(1);
  });

  it("keeps the amended scan queued when the connection drops again", async () => {
    mockPendingScans.mockResolvedValue([mealScan("scan-1"), mealScan("scan-2")]);
    mockApiFetch
      .mockRejectedValueOnce(repeatError())
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(emptySnapshot);

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockAmendRejectedScan).toHaveBeenCalledTimes(1);
    expect(mockNoteRetryable).toHaveBeenCalledWith("scan-1", "network", OWNER_USER_ID);
    expect(sentScans().map(({ key }) => key)).toEqual(["scan-1", "scan-1:1"]);
  });

  it("clears the in-flight lock after a failed sync so the next call retries the network", async () => {
    // A snapshot fetch failure (e.g. offline) must not wedge the shared
    // activeSync promise: pressing the sync button again has to attempt the
    // network again, not silently resolve a stale rejected promise.
    mockPendingScans.mockResolvedValue([]);
    mockApiFetch.mockRejectedValueOnce(new Error("Network error"));

    await expect(synchronizeScanner(OWNER_USER_ID)).rejects.toThrow("Network error");

    mockApiFetch.mockResolvedValueOnce({
      generatedAt: "t0",
      people: [],
      activities: [],
      activityStates: [],
    });

    await synchronizeScanner(OWNER_USER_ID);

    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });
});
