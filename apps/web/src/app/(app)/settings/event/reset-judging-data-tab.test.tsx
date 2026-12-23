import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResetJudgingDataTab } from "./reset-judging-data-tab";

// H53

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

const confirmButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((b) =>
    b.textContent?.includes("wipeJudgingData"),
  );

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[role="alertdialog"] input');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("ResetJudgingDataTab", () => {
  it("opens a single confirmation that wipes nothing until the phrase is typed", async () => {
    await act(async () => button("wipeJudgingData")?.click());
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(document.body.textContent).toContain("resetJudgingDataFinalDescription");
    await act(async () => confirmButton()?.click());
    expect(document.body.textContent).toContain("resetJudgingDataPhraseError");

    await type("WIPE Q");
    expect(document.body.textContent).not.toContain("resetJudgingDataPhraseError");
    await act(async () => confirmButton()?.click());
    expect(document.body.textContent).toContain("resetJudgingDataPhraseError");
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(api.post).not.toHaveBeenCalled();

    await type("WIPE Q DATA");
    await act(async () => confirmButton()?.click());
    expect(api.post).toHaveBeenCalledWith("/api/queue/admin/reset", {
      confirmationPhrase: "WIPE_Q_DATA",
      acknowledgeIrreversible: true,
    });
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("reads Cancel then the destructive action at every width", async () => {
    await act(async () => button("wipeJudgingData")?.click());
    const actions = [...document.querySelectorAll('[role="alertdialog"] button')].map(
      (b) => b.textContent,
    );
    expect(actions.indexOf("cancel")).toBeLessThan(actions.indexOf("wipeJudgingData"));
    const row = button("cancel")?.parentElement;
    expect(row?.className).not.toContain("reverse");
  });

  it("keeps the dialog open when the reset fails", async () => {
    api.post.mockRejectedValueOnce(new Error("boom"));
    await act(async () => button("wipeJudgingData")?.click());
    await type("WIPE Q DATA");
    await act(async () => confirmButton()?.click());
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  });
});
