import { describe, expect, it } from "vitest";
import {
  collectLocalizedTexts,
  editedLanguages,
  filledLanguages,
  recordEdit,
  reviewedPairSchema,
  TranslationDrafts,
  translationPlan,
  withLocalizedText,
} from "./translation";

const form = {
  fields: [{ key: "size", label: { es: "Talla", gl: null, en: "" }, options: [{ value: "m" }] }],
  title: { es: "Hola" },
};

describe("localized texts in a record (H50)", () => {
  it("finds every text by path and fills absent languages with blanks", () => {
    expect(collectLocalizedTexts(form)).toEqual([
      { field: "fields/0/label", values: { es: "Talla", gl: "", en: "" } },
      { field: "title", values: { es: "Hola", gl: "", en: "" } },
    ]);
  });

  it("replaces one language without touching the original", () => {
    const next = withLocalizedText(form, "fields/0/label", "en", "Size");
    expect(next.fields[0]?.label).toEqual({ es: "Talla", gl: null, en: "Size" });
    expect(form.fields[0]?.label.en).toBe("");
  });

  it("refuses a path the record does not have", () => {
    expect(() => withLocalizedText(form, "fields/3/label", "en", "x")).toThrow("No localized text");
    expect(() => withLocalizedText(form, "__proto__/label", "en", "x")).toThrow();
  });

  it("orders written languages by translation source", () => {
    expect(filledLanguages({ en: "Hi", es: " ", gl: "Ola" })).toEqual(["gl", "en"]);
  });

  it("rejects a pair in one language", () => {
    const pair = { source: "es", sourceText: "a", target: "es", targetText: "b" };
    expect(reviewedPairSchema.safeParse(pair).success).toBe(false);
  });
});

describe("what to translate (H50)", () => {
  const full = { es: "Uno", gl: "Un", en: "One" };

  it.each([
    ["only the blank one when two were typed", { ...full, en: "" }, ["es", "gl"], "gl", []],
    ["the blank one and those the edit left behind", { ...full, en: "" }, ["es"], "es", ["gl"]],
    ["those the edit left behind", full, ["en"], "en", ["es", "gl"]],
    ["the language not typed again", full, ["es", "gl"], "gl", ["en"]],
    ["every other language when nothing is blank", full, [], undefined, ["es", "gl", "en"]],
    ["only the blank ones when nothing was edited", { ...full, en: "" }, [], undefined, []],
  ] as const)("asks for %s", (_case, values, edited, source, retranslate) => {
    expect(translationPlan(values, edited)).toEqual({ source, retranslate });
  });

  it("forgets an edit that was undone or that belongs to another record", () => {
    const edit = { key: "title", language: "es", from: "Uno", to: "Unos" } as const;
    const edits = recordEdit([], edit);
    expect(editedLanguages(edits, "title", { ...full, es: "Unos" })).toEqual(["es"]);
    expect(editedLanguages(edits, "title", full)).toEqual([]);
    expect(recordEdit(edits, { ...edit, from: "Unos", to: "Uno" })).toEqual([]);
  });
});

describe("TranslationDrafts (H50)", () => {
  const text = { key: "title", values: { es: "Hola", gl: "", en: "" }, source: "es" as const };
  const translation = {
    key: "title",
    source: "es" as const,
    missing: ["gl" as const, "en" as const],
    outdated: [],
    suggestions: { gl: "Ola", en: "Hello" },
  };

  it("asks once and keeps corrections until the text changes", async () => {
    const drafts = new TranslationDrafts();
    const asked: string[] = [];
    const suggest = async (texts: (typeof text)[]) => {
      asked.push(...texts.map((item) => item.values.es));
      return [translation];
    };
    await drafts.load([text], suggest);
    drafts.write("title", "en", "Hi");
    expect((await drafts.load([text], suggest))[0]?.suggestions).toEqual({ gl: "Ola", en: "Hi" });
    expect(asked).toEqual(["Hola"]);

    const edited = { ...text, values: { ...text.values, es: "Adiós" } };
    expect((await drafts.load([edited], suggest))[0]?.suggestions.en).toBe("Hello");
    expect(asked).toEqual(["Hola", "Adiós"]);
  });

  it("settles a text once every language is approved", async () => {
    const drafts = new TranslationDrafts();
    await drafts.load([text], async () => [translation]);
    expect(drafts.approve([{ key: "title", target: "gl", text: "Ola" }])).toEqual([]);
    expect(drafts.approve([{ key: "title", target: "en", text: "Hi" }])).toEqual(["title"]);
  });
});
