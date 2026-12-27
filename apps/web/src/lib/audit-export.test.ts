import { describe, expect, it } from "vitest";
import { auditExportCut, auditExportRows } from "./audit-export";
import { buildCsv } from "./csv";
import { translateMessage } from "./i18n";
import type { AuditPage, AuditRow } from "./notifications";

const t = ((key, values) => translateMessage("es", key, values)) as Parameters<
  typeof auditExportRows
>[1];

const removed = (patch: Partial<AuditRow> = {}) =>
  ({
    id: 7,
    actor_id: 1,
    actor_kind: "user",
    actor_name: "Ana",
    actor_surname: "López",
    entity_type: "role",
    entity_id: "5",
    action: "remove_user",
    subject_user_id: 12,
    before: { userId: 12 },
    after: null,
    reason: null,
    ip: "203.0.113.9",
    user_agent: "Safari",
    request_id: "0b9a",
    created_at: "2026-11-09T12:00:00Z",
    ...patch,
  }) as AuditRow;

const page = (items: AuditRow[], total = items.length): AuditPage => ({
  items,
  total,
  names: { "user:12": { name: "Pau Ruiz" }, "role:5": { name: "Organizer" } },
});

describe("audit export (H53)", () => {
  it("writes each entry as the page reads it", () => {
    const [header, row] = auditExportRows(page([removed({ reason: "Se fue" })]), t, "es");
    expect(header).toEqual(["Cuándo", "Qué pasó", "Sección", "Motivo", "Iniciado por"]);
    expect(row?.slice(1)).toEqual([
      "Ana López quitó a Pau Ruiz del rol Organizer",
      expect.stringMatching(/\S/),
      "Se fue",
      "",
    ]);
  });

  it("leaves out what the page hides", () => {
    const hidden = removed({
      entity_type: "project",
      entity_id: "44",
      action: "delete",
      subject_user_id: null,
      before: { name: "Secret name" },
      reason: "attendance_changed",
    });
    const file = buildCsv(
      auditExportRows(
        { ...page([hidden]), names: { "project:44": { name: null, hidden: true } } },
        t,
        "es",
      ),
    );
    for (const secret of [
      "Secret name",
      "203.0.113.9",
      "Safari",
      "0b9a",
      "attendance_changed",
      "44",
    ])
      expect(file).not.toContain(secret);
  });

  it("keeps a name from running as a formula", () => {
    const file = buildCsv(
      auditExportRows(page([removed({ actor_name: "=HYPERLINK(1)" })]), t, "es"),
    );
    expect(file).toContain("'=HYPERLINK(1)");
  });

  it("says in the file that entries are missing", () => {
    const cut = page([removed()], 12_345);
    expect(auditExportCut(cut, t, "es")).toContain("12.345");
    expect(auditExportRows(cut, t, "es").at(-1)?.[1]).toBe(auditExportCut(cut, t, "es"));
    expect(auditExportCut(page([removed()]), t, "es")).toBeNull();
  });
});
