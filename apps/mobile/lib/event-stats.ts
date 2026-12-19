import { apiFetch } from "./api";

export interface HourBucket {
  /** UTC hour instant. */
  bucket: string;
  n: number;
}

/** `GET /api/logistics/stats` (H27); the fields the mobile Statistics page reads. */
export interface EventStats {
  accreditedCount: number;
  currentlyPresent: number;
  attendanceByRole: Array<{ role: string; eligible: number; accredited: number; inside: number }>;
  projects: {
    total: number;
    /** Optional challenges only; a mandatory one would hold every project. */
    challenges: Array<{
      challengeId: number;
      title: string;
      titleI18n: Record<string, string> | null;
      projects: number;
    }>;
  };
  hourly: { accreditations: HourBucket[]; meals: HourBucket[]; activities: HourBucket[] };
  meals: Array<{
    activityId: number;
    name: string;
    served: number;
    distinctPeople: number;
    repeats: number;
    presentAttendees: number;
  }>;
  activities: Array<{
    activityId: number;
    name: string;
    category: string;
    scans: number;
    attendees: number;
    repeats: number;
    presentAttendees: number;
  }>;
}

export function fetchEventStats(): Promise<EventStats> {
  return apiFetch<EventStats>("/api/logistics/stats");
}

export interface RoleAttendance {
  role: string;
  eligible: number;
  accredited: number;
  inside: number;
}

/** H27: the API splits a role by operator status; the page reads one row per role. */
export function attendanceByRole(rows: EventStats["attendanceByRole"]): RoleAttendance[] {
  const byRole = new Map<string, RoleAttendance>();
  for (const { role, eligible, accredited, inside } of rows) {
    const sum = byRole.get(role) ?? { role, eligible: 0, accredited: 0, inside: 0 };
    sum.eligible += eligible;
    sum.accredited += accredited;
    sum.inside += inside;
    byRole.set(role, sum);
  }
  return [...byRole.values()]
    .filter((row) => row.eligible > 0 || row.accredited > 0)
    .sort((a, b) => b.eligible - a.eligible);
}

const HOUR_MS = 3_600_000;

/** Every hour from the first bucket to the last, zero-filled, so quiet hours still take a column. */
export function continuousHours(buckets: HourBucket[]): Array<{ hour: number; n: number }> {
  if (buckets.length === 0) return [];
  const byHour = new Map(buckets.map((row) => [Date.parse(row.bucket), row.n]));
  const hours = [...byHour.keys()];
  const first = Math.min(...hours);
  const last = Math.max(...hours);
  const filled: Array<{ hour: number; n: number }> = [];
  for (let hour = first; hour <= last; hour += HOUR_MS) {
    filled.push({ hour, n: byHour.get(hour) ?? 0 });
  }
  return filled;
}

export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** The most attended first; a phone shows the leaders, not the whole table. */
export function topBy<T>(rows: T[], value: (row: T) => number, limit: number): T[] {
  return [...rows]
    .filter((row) => value(row) > 0)
    .sort((a, b) => value(b) - value(a))
    .slice(0, limit);
}
