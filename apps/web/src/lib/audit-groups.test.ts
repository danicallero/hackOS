import { describe, expect, it } from "vitest";
import { groupAuditRows } from "./audit-groups";
import type { AuditRow } from "./notifications";

const START = Date.parse("2026-11-09T12:00:00Z");

const added = (id: number, person: number, minutesAgo = 0, patch: Partial<AuditRow> = {}) =>
  ({
    id,
    actor_id: 1,
    actor_kind: "user",
    entity_type: "role",
    entity_id: "5",
    action: "assign_user",
    subject_user_id: person,
    before: null,
    after: { userId: person },
    created_at: new Date(START - minutesAgo * 60_000).toISOString(),
    ...patch,
  }) as AuditRow;

describe("groupAuditRows (H53)", () => {
  it("joins the people of consecutive entries that say the same", () => {
    const [group, ...rest] = groupAuditRows([added(3, 12), added(2, 11, 1), added(1, 10, 2)]);
    expect(rest).toEqual([]);
    expect(group).toMatchObject({ row: { id: 3 }, count: 3 });
    expect(group?.people.map(({ id }) => id)).toEqual(["12", "11", "10"]);
  });

  it("keeps apart another actor, another thing, another action and a later moment", () => {
    const rows = [
      added(6, 10),
      added(5, 11, 0, { actor_id: 2 }),
      added(4, 12, 0, { entity_id: "6" }),
      added(3, 13, 0, { action: "remove_user" }),
      added(2, 14, 0),
      added(1, 15, 30),
    ];
    expect(groupAuditRows(rows).map(({ row }) => row.id)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it("never hides a change behind another one", () => {
    const edit = (id: number, name: string) =>
      added(id, 10, 0, {
        action: "update",
        subject_user_id: null,
        before: { name: "Staff" },
        after: { name },
      });
    expect(groupAuditRows([edit(3, "Equipo"), edit(2, "Apoyo"), edit(1, "Apoyo")])).toMatchObject([
      { row: { id: 3 }, count: 1 },
      { row: { id: 2 }, count: 2 },
    ]);
  });

  it("keeps apart two bulk changes of different things", () => {
    const hide = (id: number, ids: number[]) =>
      added(id, 10, 0, {
        entity_type: "schedule",
        entity_id: "batch:hidden",
        action: "set_visibility",
        subject_user_id: null,
        after: { ids, visibility: "hidden" },
      });
    expect(groupAuditRows([hide(2, [4, 5]), hide(1, [6])]).map(({ count }) => count)).toEqual([
      1, 1,
    ]);
  });
});
