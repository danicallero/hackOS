import { type AuditRef, auditAbout } from "@hackos/shared/audit-about";
import type { AuditRow } from "./notifications";

/** Consecutive entries that differ only in the person they are about. */
export interface AuditGroup {
  row: AuditRow;
  count: number;
  people: AuditRef[];
}

const GROUP_GAP_MS = 10 * 60_000;

function groupKey(row: AuditRow): string {
  const { person: _, ...about } = { ...auditAbout(row), ...row.about };
  const actor = row.actor_id ?? row.actor_kind;
  return JSON.stringify([actor, row.initiated_by, row.entity_type, row.action, about]);
}

export function groupAuditRows(rows: readonly AuditRow[]): AuditGroup[] {
  const groups: (AuditGroup & { key: string; last: number })[] = [];
  for (const row of rows) {
    const key = groupKey(row);
    const time = Date.parse(row.created_at);
    const { person } = auditAbout(row);
    const open = groups.at(-1);
    if (open && open.key === key && open.last - time <= GROUP_GAP_MS) {
      open.count += 1;
      open.last = time;
      if (person && !open.people.some((known) => known.id === person.id)) open.people.push(person);
    } else groups.push({ row, count: 1, people: person ? [person] : [], key, last: time });
  }
  return groups.map(({ row, count, people }) => ({ row, count, people }));
}
