import type { ScanLogPage } from "@hackos/shared/scan-log";
import { apiFetch } from "./api";

export type { ScanLogEntry } from "@hackos/shared/scan-log";

export function fetchScanLog(limit: number, offset: number): Promise<ScanLogPage> {
  return apiFetch<ScanLogPage>(`/api/logistics/scan-log?limit=${limit}&offset=${offset}`);
}

export interface MyScanStats {
  accreditationCount: number;
  presenceCount: number;
  activityCount: number;
  totalCount: number;
  uniquePeopleCount: number;
  lastScanAt: string | null;
  firstScanAt: string | null;
  /** UTC hour instants, ascending, only hours with scans. */
  hourly: ScanHourBucket[];
  busiestHour: ScanHourBucket | null;
  /** Scans between 00:00 and 05:59 in the event's time zone. */
  nightScans: number;
  /** Null when the caller has no counted scans. */
  rank: number | null;
  staffCount: number;
}

export interface ScanHourBucket {
  hour: string;
  count: number;
}

export function fetchMyScanStats(): Promise<MyScanStats> {
  return apiFetch<MyScanStats>("/api/me/logistics/stats");
}
