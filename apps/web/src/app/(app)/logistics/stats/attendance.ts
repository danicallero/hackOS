import type { LogisticsStats } from "@/lib/logistics";

export interface RoleAttendance {
  role: string;
  eligible: number;
  accredited: number;
  inside: number;
}

/** H27: the API splits a role by operator status; the dashboard reads one row per role. */
export function attendanceByRole(rows: LogisticsStats["attendanceByRole"]): RoleAttendance[] {
  const byRole = new Map<string, RoleAttendance>();
  for (const { role, eligible, accredited, inside } of rows) {
    const sum = byRole.get(role) ?? { role, eligible: 0, accredited: 0, inside: 0 };
    sum.eligible += eligible;
    sum.accredited += accredited;
    sum.inside += inside;
    byRole.set(role, sum);
  }
  return [...byRole.values()].sort((a, b) => b.eligible - a.eligible);
}

export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}
