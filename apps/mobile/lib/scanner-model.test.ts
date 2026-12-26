import {
  pendingActivityScans,
  pendingBadgeClaim,
  requestForPendingScan,
  revokedBadgesFromSnapshot,
} from "./scanner-model";
import type { PendingScan } from "./scanner-types";

function pending(payload: PendingScan["payload"]): PendingScan {
  return {
    id: "stable-device-id",
    kind: payload.kind,
    payload,
    status: "pending",
    attempts: 0,
    lastError: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    acknowledgedAt: null,
    clockCorrected: false,
    rejections: 0,
  };
}

describe("offline scanner contract", () => {
  it("replays with the persisted scan id as the server idempotency key", () => {
    const request = requestForPendingScan(
      pending({
        kind: "presence",
        badgeId: "B-1",
        direction: "in",
        scannedAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    expect(request.path).toBe("/api/presence/scan");
    expect(request.headers["idempotency-key"]).toBe("stable-device-id");
    expect(request.body).toEqual({
      badgeId: "B-1",
      kind: "in",
      scannedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("installs every rotated-away badge in the replacement revocation set", () => {
    const snapshot = {
      generatedAt: "2026-01-01T00:00:00.000Z",
      people: [
        { userId: 1, badgeId: "ACTIVE-1", revokedBadgeIds: ["OLD-1", "OLD-2"] },
        { userId: 2, badgeId: "ACTIVE-2", revokedBadgeIds: ["OLD-2", "OLD-3"] },
      ],
      activities: [],
      activityStates: [],
    };
    expect(revokedBadgesFromSnapshot(snapshot)).toEqual(["OLD-1", "OLD-2", "OLD-3"]);
  });

  it("never marks a currently assigned badge as revoked when it also appears in history", () => {
    const snapshot = {
      people: [
        { badgeId: "REUSED", revokedBadgeIds: [] },
        { badgeId: "CURRENT-2", revokedBadgeIds: ["REUSED", "OLD"] },
      ],
    };
    expect(revokedBadgesFromSnapshot(snapshot)).toEqual(["OLD"]);
  });

  it("replays accreditation removal through its idempotent endpoint", () => {
    const request = requestForPendingScan(
      pending({
        kind: "badge_removal",
        userId: 42,
        currentBadgeId: "BADGE-42",
        reason: "Damaged",
      }),
    );
    expect(request.path).toBe("/api/accreditation/remove");
    expect(request.body).toEqual({ userId: 42, reason: "Damaged" });
    expect(request.headers["idempotency-key"]).toBe("stable-device-id");
  });

  it("replays manual user accreditation through the user endpoint", () => {
    const request = requestForPendingScan(
      pending({
        kind: "accreditation_user",
        userId: 42,
        badgeId: "BADGE-42",
        method: "manual",
      }),
    );
    expect(request.path).toBe("/api/accreditation/check-in-user");
    expect(request.body).toEqual({ userId: 42, badgeId: "BADGE-42", method: "manual" });
  });

  it("replays a manual presence signal through the unrestricted endpoint (H24)", () => {
    const request = requestForPendingScan(
      pending({
        kind: "presence_signal",
        userId: 42,
        direction: "out",
        occurredAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    expect(request.path).toBe("/api/presence/signals/42");
    expect(request.method).toBe("POST");
    expect(request.body).toEqual({ kind: "out", occurredAt: "2026-01-01T00:00:00.000Z" });
    expect(request.headers["idempotency-key"]).toBe("stable-device-id");
  });

  it("replays a manual activity check-in through the unrestricted endpoint (H24)", () => {
    const request = requestForPendingScan(
      pending({
        kind: "presence_signal_activity",
        userId: 42,
        activityId: 5,
        occurredAt: "2026-01-01T00:00:00.000Z",
        notes: "Backfilled from the timeline editor",
      }),
    );
    expect(request.path).toBe("/api/presence/signals/42");
    expect(request.method).toBe("POST");
    expect(request.body).toEqual({
      kind: "activity",
      activityId: 5,
      occurredAt: "2026-01-01T00:00:00.000Z",
      notes: "Backfilled from the timeline editor",
    });
  });

  it("replays a door signal edit as PATCH against its log", () => {
    const request = requestForPendingScan(
      pending({
        kind: "presence_signal_edit_door",
        logId: 11,
        direction: "in",
        occurredAt: "2026-01-01T00:00:00.000Z",
        notes: null,
      }),
    );
    expect(request.path).toBe("/api/presence/logs/11");
    expect(request.method).toBe("PATCH");
    expect(request.body).toEqual({
      kind: "in",
      scannedAt: "2026-01-01T00:00:00.000Z",
      notes: null,
    });
  });

  it("replays an activity signal edit as PATCH against its log", () => {
    const request = requestForPendingScan(
      pending({
        kind: "presence_signal_edit_activity",
        logId: 12,
        activityId: 6,
        occurredAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    expect(request.path).toBe("/api/presence/activity-logs/12");
    expect(request.method).toBe("PATCH");
    expect(request.body).toEqual({
      activityId: 6,
      occurredAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("replays a presence signal deletion as DELETE against the matching collection", () => {
    const doorDelete = requestForPendingScan(
      pending({ kind: "presence_signal_delete", source: "door", logId: 7 }),
    );
    expect(doorDelete.path).toBe("/api/presence/logs/7");
    expect(doorDelete.method).toBe("DELETE");

    const activityDelete = requestForPendingScan(
      pending({ kind: "presence_signal_delete", source: "activity", logId: 9 }),
    );
    expect(activityDelete.path).toBe("/api/presence/activity-logs/9");
    expect(activityDelete.method).toBe("DELETE");
  });
});

it("preserves a ticket credential and idempotency key for activity replay", () => {
  const request = requestForPendingScan(
    pending({
      kind: "activity",
      activityId: 7,
      ticketToken: "TICKET",
      allowRepeat: false,
      scannedAt: "2026-10-03T10:00:00Z",
    }),
  );
  expect(request.path).toBe("/api/activities/7/scan");
  expect(request.body).toEqual({
    badgeId: undefined,
    ticketToken: "TICKET",
    allowRepeat: false,
    scannedAt: "2026-10-03T10:00:00Z",
  });
  expect(request.headers["idempotency-key"]).toBe("stable-device-id");
});

describe("queued badge claims (H22, H25, H54)", () => {
  it("finds who a not-yet-synced accreditation or rotation gave a badge to", () => {
    const queue = [
      pending({ kind: "accreditation_user", userId: 5, badgeId: "B-1", method: "manual" }),
      pending({
        kind: "badge_rotation",
        userId: 6,
        currentBadgeId: "B-OLD",
        newBadgeId: "B-2",
        reason: "lost",
      }),
      pending({ kind: "accreditation", ticketToken: "tkt", badgeId: "B-3", method: "qr" }),
    ];
    expect(pendingBadgeClaim(queue, "B-1")).toEqual({ userId: 5 });
    expect(pendingBadgeClaim(queue, "B-2")).toEqual({ userId: 6 });
    expect(pendingBadgeClaim(queue, "B-3")).toEqual({ ticketToken: "tkt" });
    expect(pendingBadgeClaim(queue, "B-9")).toBeNull();
  });

  it("ignores accreditations the server already refused", () => {
    const failed = {
      ...pending({ kind: "accreditation_user", userId: 5, badgeId: "B-1", method: "manual" }),
      status: "failed" as const,
    };
    expect(pendingBadgeClaim([failed], "B-1")).toBeNull();
  });

  it("replays the client assignment time and the expected owner", () => {
    const accreditation = requestForPendingScan(
      pending({
        kind: "accreditation_user",
        userId: 5,
        badgeId: "B-1",
        method: "manual",
        assignedAt: "2026-01-01T10:00:00.000Z",
      }),
    );
    expect(accreditation.body.assignedAt).toBe("2026-01-01T10:00:00.000Z");
    const scan = requestForPendingScan(
      pending({
        kind: "activity",
        activityId: 7,
        badgeId: "B-1",
        expectedUserId: 5,
        allowRepeat: false,
        scannedAt: "2026-01-01T10:05:00.000Z",
      }),
    );
    expect(scan.body.expectedUserId).toBe(5);
    const door = requestForPendingScan(
      pending({
        kind: "presence",
        badgeId: "B-1",
        expectedUserId: 5,
        direction: "in",
        scannedAt: "2026-01-01T10:05:00.000Z",
      }),
    );
    expect(door.body.expectedUserId).toBe(5);
  });
});

describe("pendingActivityScans (H26)", () => {
  const person = { userId: 7, badgeId: null, ticketToken: "T-7" };
  const activity = (extra: Partial<Extract<PendingScan["payload"], { kind: "activity" }>>) =>
    pending({
      kind: "activity",
      activityId: 3,
      allowRepeat: false,
      scannedAt: "2026-01-01T00:00:00.000Z",
      ...extra,
    });

  it("counts a queued scan of a badge accredited on this device as the same person", () => {
    const queue = [activity({ badgeId: "NEW-BADGE", expectedUserId: 7 })];
    expect(pendingActivityScans(queue, 3, person, "NEW-BADGE")).toBe(1);
  });

  it("matches the scanned code, the ticket or the expected owner", () => {
    const queue = [
      activity({ badgeId: "B-1" }),
      activity({ ticketToken: "T-7" }),
      activity({ badgeId: "OTHER", expectedUserId: 7 }),
    ];
    expect(pendingActivityScans(queue, 3, person, "B-1")).toBe(3);
  });

  it("ignores other activities, other people and settled scans", () => {
    const queue = [
      activity({ activityId: 4, badgeId: "B-1" }),
      activity({ badgeId: "B-2" }),
      { ...activity({ badgeId: "B-1" }), status: "acknowledged" as const },
      { ...activity({ badgeId: "B-1" }), status: "failed" as const },
    ];
    expect(pendingActivityScans(queue, 3, person, "B-1")).toBe(0);
  });
});
