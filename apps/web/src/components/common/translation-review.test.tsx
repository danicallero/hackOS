import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";
import type { ReviewText } from "@/lib/translations";
import { MultilingualInput } from "./multilingual-input";
import { TranslateButton, TranslationReview } from "./translation-review";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api,
}));
vi.mock("@/lib/toast", () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "es",
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  resetServerStateForTests();
  api.get.mockReset().mockResolvedValue({ available: true });
  api.post.mockReset();
  toastError.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const texts: ReviewText[] = [
  { key: "title", label: "Title", values: { es: "Hola", gl: "Ola", en: "" } },
  { key: "empty", label: "Empty", values: { es: "", gl: "", en: "" } },
];
const suggestion = {
  texts: [
    { key: "title", source: "es", missing: ["en"], outdated: [], suggestions: { en: "Hello" } },
  ],
};
const click = (name: string) =>
  act(async () => userEvent.click(getByRole(document.body, "button", { name })));

describe("translation review (H50)", () => {
  it("asks only for the written texts and hands over an approved text as edited", async () => {
    api.post.mockResolvedValueOnce(suggestion).mockResolvedValueOnce({ recorded: 1 });
    const onApply = vi.fn();
    await act(async () => root.render(<TranslateButton texts={texts} onApply={onApply} />));
    await click("toastTranslate");
    expect(api.post).toHaveBeenCalledWith("/api/translations/suggest", {
      texts: [{ key: "title", values: texts[0]?.values }],
    });
    expect(onApply).not.toHaveBeenCalled();

    const draft = getByRole(document.body, "textbox", { name: "Title (englishTag)" });
    expect(document.querySelectorAll("textarea")).toHaveLength(2);
    await act(async () => userEvent.clear(draft));
    await act(async () => userEvent.type(draft, "Hi"));
    await click("approveTranslation Title (englishTag)");

    expect(api.post).toHaveBeenLastCalledWith("/api/translations/reviewed", {
      pairs: [{ source: "es", sourceText: "Hola", target: "en", targetText: "Hi" }],
    });
    expect(onApply).toHaveBeenCalledWith([
      expect.objectContaining({ key: "title", target: "en", text: "Hi", previousText: "" }),
    ]);
  });

  it("keeps what is left, corrected, after approving one language and closing", async () => {
    api.post
      .mockResolvedValueOnce({
        texts: [
          {
            key: "text",
            source: "es",
            missing: ["gl", "en"],
            outdated: [],
            suggestions: { gl: "Ola", en: "Hello" },
          },
        ],
      })
      .mockResolvedValueOnce({ recorded: 1 });
    function Form() {
      const [text, setText] = useState({ es: "Hol", gl: "", en: "" });
      return <MultilingualInput label="Title" value={text} onChange={setText} />;
    }
    await act(async () => root.render(<Form />));
    await act(async () => userEvent.type(getByRole(container, "textbox"), "a"));
    await click("translateText, Title");
    const english = { name: "Title (englishTag)" };
    await act(async () => userEvent.type(getByRole(document.body, "textbox", english), " all"));
    await click("approveTranslation Title (galicianTag)");
    expect(getByRole(document.body, "dialog").textContent).toContain("translationApproved");
    await click("cancel");
    expect(queryByRole(document.body, "dialog")).toBeNull();

    await click("translateText, Title");
    const reopened = getByRole(document.body, "textbox", english) as HTMLTextAreaElement;
    expect(reopened.value).toBe("Hello all");
    expect(api.post).toHaveBeenCalledTimes(2);
  });

  it("offers the stars after an edit and shows what each language would replace", async () => {
    api.post
      .mockResolvedValueOnce({
        texts: [
          {
            key: "text",
            source: "en",
            missing: [],
            outdated: [],
            suggestions: { es: "Hola a todos", gl: "Ola a todos" },
          },
        ],
      })
      .mockResolvedValueOnce({ recorded: 1 });
    let value = { es: "Hola", gl: "Ola", en: "Hello" };
    function Form() {
      const [text, setText] = useState(value);
      value = text;
      return (
        <MultilingualInput label="Title" value={text} onChange={setText} initialLanguage="en" />
      );
    }
    await act(async () => root.render(<Form />));
    expect(queryByRole(container, "button", { name: "translateText, Title" })).toBeNull();
    await act(async () => userEvent.type(getByRole(container, "textbox"), " all"));
    await click("translateText, Title");
    expect(api.post).toHaveBeenCalledWith("/api/translations/suggest", {
      texts: [
        {
          key: "text",
          values: { es: "Hola", gl: "Ola", en: "Hello all" },
          source: "en",
          retranslate: ["es", "gl"],
        },
      ],
    });
    expect(getByRole(document.body, "dialog").textContent).toContain("translationReplacesOla");

    await act(async () =>
      userEvent.click(
        getByRole(document.body, "button", {
          name: "translationKeepCurrent Title (galicianTag)",
        }),
      ),
    );
    await click("approveAllTranslations 1");
    expect(value).toEqual({ es: "Hola a todos", gl: "Ola", en: "Hello all" });
    expect(queryByRole(container, "button", { name: "translateText, Title" })).toBeNull();
  });

  it("keeps the draft when an approval fails", async () => {
    api.post.mockResolvedValueOnce(suggestion).mockRejectedValueOnce(new Error("down"));
    const onApply = vi.fn();
    await act(async () => root.render(<TranslateButton texts={texts} onApply={onApply} />));
    await click("toastTranslate");
    await click("approveAllTranslations 1");
    expect(toastError).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    const draft = getByRole(document.body, "textbox", { name: "Title (englishTag)" });
    expect((draft as HTMLTextAreaElement).value).toBe("Hello");
  });

  it("is not offered without a provider", async () => {
    api.get.mockResolvedValue({ available: false });
    await act(async () => root.render(<TranslateButton texts={texts} onApply={vi.fn()} />));
    expect(queryByRole(document.body, "button", { name: "toastTranslate" })).toBeNull();
  });

  it("approves every text of a language together when the record saves it whole", async () => {
    const onApprove = vi.fn().mockResolvedValue(undefined);
    const state = { source: "es" as const, missing: ["en" as const], outdated: [] };
    await act(async () =>
      root.render(
        <TranslationReview
          open
          onOpenChange={vi.fn()}
          title="Announcement"
          texts={["title", "body"].map((key) => ({
            key,
            label: key,
            values: { es: "Hola", gl: "Ola", en: "" },
          }))}
          states={
            new Map([
              ["title", state],
              ["body", state],
            ])
          }
          canSuggest={false}
          wholeLanguages
          onApprove={onApprove}
        />,
      ),
    );
    for (const key of ["title", "body"])
      await act(async () =>
        userEvent.type(
          getByRole(document.body, "textbox", { name: `${key} (englishTag)` }),
          `${key} en`,
        ),
      );
    await click("approveTranslation title (englishTag)");
    expect(api.post).not.toHaveBeenCalled();
    expect(onApprove.mock.calls[0]?.[0].map((item: { text: string }) => item.text)).toEqual([
      "title en",
      "body en",
    ]);
  });
});
