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

const last = new Map<number, { json: string; snapshot: ScannerSnapshot }>();

export function unchangedSnapshot(ownerUserId: number, json: string): ScannerSnapshot | null {
  const memo = last.get(ownerUserId);
  return memo?.json === json ? memo.snapshot : null;
}

export function rememberSnapshot(ownerUserId: number, json: string, snapshot: ScannerSnapshot) {
  last.set(ownerUserId, { json, snapshot });
}

/** The roster cache was wiped or replaced elsewhere: the next response must be written again. */
export function forgetSnapshot(ownerUserId?: number) {
  if (ownerUserId === undefined) last.clear();
  else last.delete(ownerUserId);
}
