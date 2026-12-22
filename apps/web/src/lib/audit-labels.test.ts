import { describe, expect, it } from "vitest";
import { getAuditFieldLabel, getAuditValueLabel } from "./audit-labels";
import type { Translate } from "./i18n";

const t = ((key: string) => key) as Translate;

describe("audit labels (H53)", () => {
  it("names a translated field by its field and language, not its column", () => {
    const label = getAuditFieldLabel("description_i18n.es", t);
    expect(label).not.toContain("i18n");
    expect(label).toMatch(/\(ES\)$/);
  });

  it("formats a stored instant instead of printing ISO", () => {
    const value = getAuditValueLabel("2026-05-04T10:00:00.000Z", "starts_at", "schedule", t, "en");
    expect(value).not.toContain("T10:00:00");
    expect(value).toContain("2026");
  });
});
