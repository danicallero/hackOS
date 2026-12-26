import {
  expectSnapshot,
  forgetSnapshot,
  isExpectedSnapshot,
  snapshotFingerprint,
  unchangedSnapshot,
} from "./scanner-snapshot-memo";
import type { ScannerSnapshot } from "./scanner-types";

const snapshot = { people: [] } as unknown as ScannerSnapshot;

describe("scanner snapshot memo (H22-H26)", () => {
  afterEach(() => forgetSnapshot());

  it("returns the same object only for an identical response of the same owner", () => {
    expectSnapshot(1, '{"a":1}', snapshot).saved = true;
    expect(unchangedSnapshot(1, '{"a":1}')).toBe(snapshot);
    expect(unchangedSnapshot(1, '{"a":2}')).toBeNull();
    expect(unchangedSnapshot(2, '{"a":1}')).toBeNull();
  });

  it("does not take a snapshot still being saved for one on the device (#2004)", () => {
    expectSnapshot(1, "x", snapshot);
    expect(unchangedSnapshot(1, "x")).toBeNull();
  });

  it("ignores generation time but detects roster changes", () => {
    const first = { ...snapshot, generatedAt: "2026-01-01", people: [] };
    const later = { ...first, generatedAt: "2026-01-02" };
    expect(snapshotFingerprint(first)).toBe(snapshotFingerprint(later));
    expect(snapshotFingerprint({ ...later, people: [{ userId: 1 }] } as ScannerSnapshot)).not.toBe(
      snapshotFingerprint(first),
    );
  });

  it("forgets after the roster cache is wiped so the next response is written again", () => {
    const memo = expectSnapshot(1, "x", snapshot);
    memo.saved = true;
    forgetSnapshot(1);
    expect(isExpectedSnapshot(1, memo)).toBe(false);
    expect(unchangedSnapshot(1, "x")).toBeNull();
  });
});
