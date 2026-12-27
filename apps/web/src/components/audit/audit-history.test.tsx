import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuditHistory } from "./audit-history";

const state = vi.hoisted(() => ({ canRead: true, queryAudit: vi.fn() }));
vi.mock("@/lib/session", () => ({ useCan: () => state.canRead }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/notifications", () => ({ notificationsApi: { queryAudit: state.queryAudit } }));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (read: () => unknown) => {
    read();
    return { data: null, error: null, loading: true, refetch: vi.fn() };
  },
}));
vi.mock("@/components/audit/audit-table", () => ({ AuditTable: () => "the entries" }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

async function render(element: React.ReactNode) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(element));
  return container;
}

describe("history of one thing (H53)", () => {
  beforeEach(() => {
    state.canRead = true;
    state.queryAudit.mockClear();
  });

  it("asks for the entries only when it opens", async () => {
    const container = await render(<AuditHistory kind="role" id={3} />);
    expect(state.queryAudit).not.toHaveBeenCalled();
    await act(async () => container.querySelector("button")?.click());
    expect(state.queryAudit).toHaveBeenCalledWith({ about: "role:3", limit: 10, offset: 0 });
    expect(container.textContent).toContain("the entries");
  });

  it("is not there for who cannot read the audit log", async () => {
    state.canRead = false;
    const container = await render(<AuditHistory kind="settings" />);
    expect(container.innerHTML).toBe("");
  });
});
