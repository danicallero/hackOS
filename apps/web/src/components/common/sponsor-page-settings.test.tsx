import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SponsorPageSettings } from "@/components/forms/sponsor-page-settings";
import { ApiError, api } from "@/lib/api";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/toast", () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { put: vi.fn(), get: vi.fn().mockResolvedValue({ available: false }) },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const settings = { body: { en: "Bring items", es: "", gl: "" }, shared: false, dueDate: null };
const onChange = vi.fn();
let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  vi.mocked(api.put).mockReset();
  onChange.mockReset();
  toastError.mockReset();
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
});

const render = (canManage = true) =>
  act(async () =>
    root.render(
      <SponsorPageSettings
        page="merch"
        settings={settings}
        canManage={canManage}
        onChange={onChange}
      />,
    ),
  );
const user = userEvent.setup();
const click = (element: Element) => act(async () => user.click(element));
const open = () => click(node.querySelector('[aria-label="sponsorPageSettings"]')!);
const item = (role: string) => document.querySelector(`[role="${role}"]`)!;

describe("sponsor page settings (H71)", () => {
  it("renders nothing without sponsor management", async () => {
    await render(false);
    expect(node.innerHTML).toBe("");
  });

  it("reports a failed visibility change and keeps the stored state", async () => {
    vi.mocked(api.put).mockRejectedValue(new ApiError(403, "forbidden", "denied"));
    await render();
    await open();
    await click(item("menuitemcheckbox"));
    expect(toastError).toHaveBeenCalledWith(expect.any(String), "visibleToOtherCompanies");
    expect(onChange).not.toHaveBeenCalled();
    expect(item("menuitemcheckbox").getAttribute("aria-checked")).toBe("false");
  });

  it("saves the instructions, keeping the dialog open with the reason when it fails", async () => {
    vi.mocked(api.put).mockRejectedValueOnce(new ApiError(503, "unavailable", "down"));
    await render();
    await open();
    await click(item("menuitem"));
    const save = () =>
      [...document.querySelectorAll('[role="dialog"] button')].find(
        (button) => button.textContent === "saveInstructions",
      )!;
    await click(save());
    expect(document.querySelector('[role="alert"]')).not.toBeNull();

    const saved = { ...settings, body: { en: "Bring items", es: "", gl: "" } };
    vi.mocked(api.put).mockResolvedValue(saved);
    await click(save());
    expect(api.put).toHaveBeenLastCalledWith("/api/sponsor-pages/merch", {
      body: settings.body,
      dueDate: null,
    });
    expect(onChange).toHaveBeenCalledWith(saved);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("saves the page's deadline with its instructions (H73)", async () => {
    vi.mocked(api.put).mockResolvedValue({ ...settings, dueDate: "2027-02-15" });
    await render();
    await open();
    await click(item("menuitem"));
    const input = document.querySelector<HTMLInputElement>("#merch-due-on")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        input,
        "2027-02-15",
      );
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(
      [...document.querySelectorAll('[role="dialog"] button')].find(
        (button) => button.textContent === "saveInstructions",
      )!,
    );
    expect(api.put).toHaveBeenLastCalledWith("/api/sponsor-pages/merch", {
      body: settings.body,
      dueDate: "2027-02-15",
    });
  });
});
