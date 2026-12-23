import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BeforePanels } from "./before-panels";

const prefs = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
const toasts = vi.hoisted(() => ({ showErrorToast: vi.fn() }));
vi.mock("@/lib/logistics", () => ({ uiPrefsApi: prefs }));
vi.mock("@/lib/toast", () => toasts);
vi.mock("@/lib/i18n", () => {
  const t = (key: string) => key;
  return { pickText: () => "", useLocale: () => ({ t, language: "en" }) };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  prefs.get.mockReset();
  prefs.set.mockReset().mockResolvedValue({});
  toasts.showErrorToast.mockReset();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

async function resetLayout() {
  await act(async () =>
    root.render(
      <BeforePanels
        applicationId={7}
        stats={null}
        loading={false}
        error={null}
        onRetry={async () => {}}
        editMode
      />,
    ),
  );
  const button = [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes("resetStatisticsLayout"),
  );
  await act(async () => button?.click());
}

describe("statistics layout sync (H27)", () => {
  it("keeps other forms' layouts when the first read failed", async () => {
    prefs.get
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ applicationStatsLayouts: { "3": { hidden: ["shirt-sizes"] } } });
    await resetLayout();
    expect(prefs.set).toHaveBeenCalledWith("applicationStatsLayouts", {
      "3": { hidden: ["shirt-sizes"] },
      "7": expect.any(Object),
    });
  });

  it("reports a layout that could not be saved to the account", async () => {
    const failure = new Error("nope");
    prefs.get.mockResolvedValue({});
    prefs.set.mockRejectedValue(failure);
    await resetLayout();
    expect(toasts.showErrorToast).toHaveBeenCalledWith(failure, "couldNotSavePreference");
  });
});
