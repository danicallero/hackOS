import type { AuditReader } from "@hackos/shared/audit-sentence";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUDIT_WORDS } from "@/lib/audit-reader";
import type { AuditRow } from "@/lib/notifications";
import { AuditChanges } from "./audit-changes";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: object) => (values ? `${key} ${Object.values(values)}` : key),
    language: "es",
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const reader: AuditReader = {
  words: AUDIT_WORDS.es,
  names: {},
  date: (iso) => iso.slice(0, 10),
  period: (startsAt, endsAt) => `${startsAt}/${endsAt}`,
  number: String,
  list: (items) => items.join(", "),
  capability: (key) => key,
  step: (key) => key,
};

let unmount = () => {};
function render(row: Partial<AuditRow>): HTMLElement {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(<AuditChanges row={row as AuditRow} reader={reader} />));
  unmount = () => act(() => root.unmount());
  return container;
}
afterEach(() => unmount());

describe("what changed in an audit entry (H53)", () => {
  const settings = { entity_type: "event_config", entity_id: "1", action: "updated" };

  it("shows nothing when the sentence already says it", () => {
    const page = render({
      entity_type: "role",
      entity_id: "3",
      action: "remove_user",
      before: { userId: 7 },
    });
    expect(page.textContent).toBe("");
  });

  it("says what came into a list and what went out", () => {
    const page = render({
      ...settings,
      before: { shirtSizes: ["S", "M"], name: "HackUDC" },
      after: { shirtSizes: ["M", "XL"], name: "HackUDC 2027" },
    });
    expect(page.textContent).toContain("auditListAdded XL");
    expect(page.textContent).toContain("auditListRemoved S");
    expect(page.textContent).toContain("HackUDC 2027");
    expect(page.textContent).not.toContain("shirtSizes");
  });
});
