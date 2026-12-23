import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClaimLimitPanel } from "./claim-limit-panel";

// H68

const slots = vi.hoisted(() => ({
  claimLimit: vi.fn(),
  companyLimits: vi.fn(),
  setClaimLimit: vi.fn(),
  setCompanyLimit: vi.fn(),
}));
vi.mock("@/lib/sponsor-slots", () => ({ sponsorSlotsApi: slots }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();

beforeEach(async () => {
  slots.claimLimit.mockReset().mockResolvedValue({ claimLimit: 1 });
  slots.companyLimits.mockReset().mockResolvedValue({
    companies: [
      { id: 7, name: "Acme", claimLimit: null },
      { id: 8, name: "Globex", claimLimit: 3 },
    ],
  });
  slots.setClaimLimit.mockReset().mockResolvedValue({ claimLimit: 2 });
  slots.setCompanyLimit.mockReset().mockResolvedValue({});
  onClose.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<ClaimLimitPanel open onClose={onClose} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function type(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const save = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent === "saveWaitingRoomLimit",
  );

describe("ClaimLimitPanel", () => {
  it("opens as a side panel and saves only what changed", async () => {
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Globex");
    expect(save()?.disabled).toBe(true);
    await type("#slot-claim-limit", "2");
    await type("#company-limit-8", "");
    await act(async () => save()?.click());
    expect(slots.setClaimLimit).toHaveBeenCalledWith(2);
    expect(slots.setCompanyLimit).toHaveBeenCalledTimes(1);
    expect(slots.setCompanyLimit).toHaveBeenCalledWith(8, null);
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the typed limits when saving fails (H68)", async () => {
    slots.setCompanyLimit.mockRejectedValue(new Error("boom"));
    await type("#slot-claim-limit", "2");
    await type("#company-limit-8", "5");
    await act(async () => save()?.click());
    expect(document.querySelector<HTMLInputElement>("#company-limit-8")?.value).toBe("5");
    expect(save()?.disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lays every limit input in one column of the same size", async () => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const boxes = [...document.querySelectorAll<HTMLInputElement>('[role="dialog"] input')].map(
      (input) => input.getBoundingClientRect(),
    );
    expect(boxes).toHaveLength(3);
    for (const box of boxes) {
      expect(Math.round(box.left)).toBe(Math.round(boxes[0].left));
      expect(Math.round(box.width)).toBe(Math.round(boxes[0].width));
      expect(Math.round(box.height)).toBe(Math.round(boxes[0].height));
    }
  });

  it("refuses a limit outside 1 to 50", async () => {
    await type("#company-limit-7", "51");
    await act(async () => save()?.click());
    expect(document.querySelector("#company-limit-7-error")).not.toBeNull();
    expect(document.activeElement?.id).toBe("company-limit-7");
  });
});
