import { scannerQueueHealth } from "./scanner-state";
import type { PendingScan } from "./scanner-types";

function scan(status: PendingScan["status"], lastError: string | null = null): PendingScan {
  return {
    id: `${status}-${lastError ?? "clean"}`,
    kind: "presence",
    payload: {
      kind: "presence",
      badgeId: "B-1",
      direction: "in",
      scannedAt: "2026-01-01T00:00:00.000Z",
    },
    status,
    attempts: 1,
    lastError,
    createdAt: "2026-01-01T00:00:00.000Z",
    acknowledgedAt: status === "acknowledged" ? "2026-01-01T00:00:01.000Z" : null,
    clockCorrected: false,
    rejections: 0,
  };
}

describe("scanner queue health", () => {
  it("counts waiting, rejected and confirmed scans", () => {
    expect(
      scannerQueueHealth(
        [
          scan("pending"),
          scan("pending", "Network request failed"),
          scan("failed", "Badge revoked"),
          scan("acknowledged"),
        ],
        null,
      ),
    ).toEqual({ saved: 2, attention: 1, confirmed: 1, needsAttention: true });
  });

  it("asks for attention when the device cannot save scans, with nothing in the queue", () => {
    expect(scannerQueueHealth([], null).needsAttention).toBe(false);
    expect(scannerQueueHealth([], new Error("disk full")).needsAttention).toBe(true);
  });
});
