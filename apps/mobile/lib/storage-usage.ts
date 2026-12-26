import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

import { clearOfflineCache, getOfflineCacheBytes } from "./offline-cache";
import { wipeAllOfflineScanQueues, wipeAttendanceRoster, wipeOfflineScanQueue } from "./scanner-db";
import { registerSignOutListener } from "./sign-out-events";

export interface StorageUsage {
  /** Offline API fallback cache (schedule, wallet, notifications — see offline-cache.ts). */
  offlineDataBytes: number;
  /** Downloaded/derived files sitting in the OS-managed cache dir (wallet passes, attendance roster). */
  downloadedFilesBytes: number;
  totalBytes: number;
}

export async function getStorageUsage(): Promise<StorageUsage> {
  const offlineDataBytes = await getOfflineCacheBytes();
  const downloadedFilesBytes = getCacheDirectoryBytes();
  return {
    offlineDataBytes,
    downloadedFilesBytes,
    totalBytes: offlineDataBytes + downloadedFilesBytes,
  };
}

function getCacheDirectoryBytes(): number {
  try {
    return Paths.cache.size ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Clears every disposable cache: the offline API fallback, downloaded wallet
 * passes, and (for operators) the attendance roster. Deliberately leaves the
 * offline scan queue alone — see scanner-db.ts — since it's the only record
 * of not-yet-synced transactions until they reach the server.
 */
export async function clearAllCaches(operator: boolean): Promise<void> {
  await clearOfflineCache();
  clearDownloadedFiles();
  if (operator) await wipeAttendanceRoster();
}

/**
 * Stronger than the user-facing cache button: account closure must remove
 * the profile cache, wallet pass files, roster, and the owner's encrypted
 * offline queue. The ordinary cache button intentionally keeps staff work.
 */
export async function clearAccountData(ownerUserId: number): Promise<void> {
  const results = await Promise.allSettled([
    clearOfflineCache(),
    wipeAttendanceRoster(),
    wipeOfflineScanQueue(ownerUserId),
  ]);
  clearDownloadedFiles();
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  if (failure) throw failure.reason;
}

/**
 * Removes every local artifact associated with one API environment. Unlike
 * ordinary sign-out, this discards every owner's pending scanner work: queue
 * payloads, roster entries and cached reads from one endpoint cannot be sent
 * to another endpoint after a developer mode change.
 */
export async function clearApiEnvironmentData(): Promise<void> {
  const results = await Promise.allSettled([
    clearOfflineCache(),
    wipeAttendanceRoster(),
    wipeAllOfflineScanQueues(),
  ]);
  clearDownloadedFiles();
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  if (failure) throw failure.reason;
}

const ROSTER_WIPE_PENDING_KEY = "hackos.roster-wipe-pending";

/** Wallet passes, private files opened in the viewer (CVs) and their rendered pages. */
function clearDownloadedFiles(): void {
  const attempt = (work: () => void) => {
    try {
      work();
    } catch (error) {
      console.warn("Could not clear downloaded files", error);
    }
  };
  attempt(() => {
    for (const entry of Paths.cache.list()) {
      const isPrivate =
        entry instanceof File
          ? entry.extension === ".pkpass"
          : entry.name === "viewer" || entry.name.startsWith("pdf-pages-");
      if (isPrivate) attempt(() => entry.delete());
    }
  });
}

async function wipeRosterUntilDone(): Promise<void> {
  try {
    await SecureStore.setItemAsync(ROSTER_WIPE_PENDING_KEY, "1");
    await wipeAttendanceRoster();
    await SecureStore.deleteItemAsync(ROSTER_WIPE_PENDING_KEY);
  } catch (error) {
    console.warn("Could not wipe the attendance roster", error);
  }
}

/** A wipe that failed at sign-out is finished on the next launch. */
export async function retryPendingRosterWipe(): Promise<void> {
  if (await SecureStore.getItemAsync(ROSTER_WIPE_PENDING_KEY)) await wipeRosterUntilDone();
}

// The offline scan queue is user-owned and survives a re-login; the roster and downloads do not.
registerSignOutListener(async () => {
  clearDownloadedFiles();
  await wipeRosterUntilDone();
});

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value < 10 && unitIndex > 0 ? value.toFixed(1) : Math.round(value)} ${units[unitIndex]}`;
}
