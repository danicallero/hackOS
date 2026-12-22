// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uiPrefsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { useScheduleTableConfig } from "./schedule-table-config";

vi.mock("@/lib/logistics", () => ({ uiPrefsApi: { get: vi.fn(), set: vi.fn() } }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/i18n", () => {
  const t = (key: string) => key;
  return { useLocale: () => ({ t, language: "en" }) };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root;
let table: ReturnType<typeof useScheduleTableConfig>;

function Harness() {
  table = useScheduleTableConfig();
  return null;
}

beforeEach(() => {
  vi.resetAllMocks();
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
});

// H59: the column set follows the account, so a failed sync must be visible.
describe("schedule table preferences", () => {
  it("reports a failed account read", async () => {
    vi.mocked(uiPrefsApi.get).mockRejectedValue(new Error("offline"));
    await act(async () => root.render(<Harness />));
    expect(toast.error).toHaveBeenCalledWith("couldNotLoadPreferencesToast", "columnsAction");
  });

  it("reports a failed account write", async () => {
    vi.mocked(uiPrefsApi.get).mockResolvedValue({});
    vi.mocked(uiPrefsApi.set).mockRejectedValue(new Error("offline"));
    await act(async () => root.render(<Harness />));
    await act(async () => table[1](table[0]));
    expect(toast.error).toHaveBeenCalledWith("couldNotSavePreference", "columnsAction");
  });
});
