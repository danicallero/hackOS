import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResetJudgingDataTab } from "./reset-judging-data-tab";

// H53: the event-wide reset is one confirmation gated by the typed phrase.

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string) => (key === "resetJudgingDataPhrase" ? "WIPE Q DATA" : key),
    language: "en",
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  api.post.mockReset().mockResolvedValue({ ok: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<ResetJudgingDataTab />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const button = (text: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text));

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[role="alertdialog"] input');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("ResetJudgingDataTab", () => {
  it("opens a single confirmation that stays locked until the phrase is typed", async () => {
    await act(async () => button("reviewJudgingDataReset")?.click());
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(document.body.textContent).toContain("resetJudgingDataFinalDescription");
    expect(button("wipeJudgingData")?.disabled).toBe(true);

    await type("WIPE Q");
    expect(button("wipeJudgingData")?.disabled).toBe(true);

    await type("WIPE Q DATA");
    expect(button("wipeJudgingData")?.disabled).toBe(false);
    await act(async () => button("wipeJudgingData")?.click());
    expect(api.post).toHaveBeenCalledWith("/api/queue/admin/reset", {
      confirmationPhrase: "WIPE_Q_DATA",
      acknowledgeIrreversible: true,
    });
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("reads Cancel then the destructive action at every width", async () => {
    await act(async () => button("reviewJudgingDataReset")?.click());
    const actions = [...document.querySelectorAll('[role="alertdialog"] button')].map(
      (b) => b.textContent,
    );
    expect(actions.indexOf("cancel")).toBeLessThan(actions.indexOf("wipeJudgingData"));
    const row = button("cancel")?.parentElement;
    expect(row?.className).not.toContain("reverse");
  });

  it("keeps the dialog open when the reset fails", async () => {
    api.post.mockRejectedValueOnce(new Error("boom"));
    await act(async () => button("reviewJudgingDataReset")?.click());
    await type("WIPE Q DATA");
    await act(async () => button("wipeJudgingData")?.click());
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  });
});
