import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import AuditPage from "./page";

const vocabulary = vi.hoisted(() => ({ reload: vi.fn() }));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: () => ({ data: null, error: new Error("boom"), reload: vocabulary.reload }),
}));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({ data: null, error: null, loading: false, refetch: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/lib/api-error-text", () => ({
  apiErrorText: (_err: unknown, _t: unknown, fallback: string) => fallback,
  canRetry: () => true,
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/components/audit/audit-table", () => ({ AuditTable: () => null }));
vi.mock("@/components/common/list-toolbar", () => ({ ListToolbar: () => null }));
vi.mock("@/components/common/page-header", () => ({ PageHeader: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("audit log filters (H53)", () => {
  it("says the filter vocabulary failed to load and retries it", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<AuditPage />));
    expect(container.textContent).toContain("couldNotLoadAuditLog");

    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "retry");
    await act(async () => retry?.click());
    expect(vocabulary.reload).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });
});
