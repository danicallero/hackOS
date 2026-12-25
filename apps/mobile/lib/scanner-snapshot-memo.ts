import type { ScannerSnapshot } from "./scanner-types";

/**
 * H22-H26: the last snapshot an owner synchronized, as the server sent it. An
 * identical response is not re-written to SQLite nor re-published, so a 15 s
 * poll on an unchanged roster costs one request instead of a full replace-all
 * and a re-render of every mounted directory.
 */
export function snapshotFingerprint(snapshot: ScannerSnapshot): string {
  const { generatedAt: _generatedAt, ...content } = snapshot;
  return JSON.stringify(content);
}

export interface SnapshotMemo {
  readonly json: string;
  readonly snapshot: ScannerSnapshot;
  saved: boolean;
}

const last = new Map<number, SnapshotMemo>();

/** Only a snapshot known to be on the device: a save under way may still fail. */
export function unchangedSnapshot(ownerUserId: number, json: string): ScannerSnapshot | null {
  const memo = last.get(ownerUserId);
  return memo?.saved && memo.json === json ? memo.snapshot : null;
}

export function expectSnapshot(
  ownerUserId: number,
  json: string,
  snapshot: ScannerSnapshot,
): SnapshotMemo {
  const memo = { json, snapshot, saved: false };
  last.set(ownerUserId, memo);
  return memo;
}

/** False once a newer snapshot took its place or the roster was wiped. */
export function isExpectedSnapshot(ownerUserId: number, memo: SnapshotMemo): boolean {
  return last.get(ownerUserId) === memo;
}

/** The roster cache was wiped or replaced elsewhere: the next response must be written again. */
export function forgetSnapshot(ownerUserId?: number) {
  if (ownerUserId === undefined) last.clear();
  else last.delete(ownerUserId);
}
