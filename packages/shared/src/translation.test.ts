import { describe, expect, it } from "vitest";
import {
  collectLocalizedTexts,
  editedLanguages,
  filledLanguages,
  missingLanguages,
  postponeTranslations,
  recordEdit,
  reviewedPairSchema,
  shouldOfferTranslations,
  TranslationDrafts,
  translateAllPlan,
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

describe("missing translations of a saved record (H50, #2089)", () => {
  const title = { key: "title", values: { es: "Uno", gl: "", en: "One" } };
  const place = { key: "location", values: { es: "", gl: "", en: "" } };

  it("counts only the blanks of a text that someone wrote", () => {
    expect(missingLanguages(title.values)).toEqual(["gl"]);
    expect(missingLanguages(place.values)).toEqual([]);
  });

  it("offers them until they are postponed, and again once one changes", () => {
    expect(shouldOfferTranslations(null, "1", [title, place])).toBe(true);
    const stored = postponeTranslations(null, "1", [title, place]);
    expect(shouldOfferTranslations(stored, "1", [title, place])).toBe(false);
    expect(shouldOfferTranslations(stored, "2", [title])).toBe(true);
    const written = { ...place, values: { ...place.values, es: "Sala" } };
    expect(shouldOfferTranslations(stored, "1", [title, written])).toBe(true);
    const complete = { ...title, values: { ...title.values, gl: "Un" } };
    expect(shouldOfferTranslations(null, "1", [complete, place])).toBe(false);
  });

  it("does not offer a text without letters", () => {
    const room = { key: "name", values: { es: "2.4", gl: "", en: "" } };
    expect(shouldOfferTranslations(null, "1", [room])).toBe(false);
    expect(shouldOfferTranslations(null, "1", [room, title])).toBe(true);
  });

  it("remembers a limited number of records and survives a damaged value", () => {
    let stored: string | null = "{broken";
    for (let id = 0; id < 60; id += 1) stored = postponeTranslations(stored, String(id), [title]);
    expect(shouldOfferTranslations(stored, "0", [title])).toBe(true);
    expect(shouldOfferTranslations(stored, "59", [title])).toBe(false);
  });

  it("leaves complete texts alone while another one needs work", () => {
    const complete = { key: "description", values: { es: "Dos", gl: "Dous", en: "Two" } };
    const plan = translateAllPlan([title, complete], () => []);
    expect(plan.map((text) => text.retranslate)).toEqual([[], undefined]);
    expect(translateAllPlan([complete], () => [])[0]?.retranslate).toEqual(["es", "gl", "en"]);
  });

  it("keeps the texts that did arrive when another request fails", async () => {
    const drafts = new TranslationDrafts();
    const failure = new Error("down");
    const answer = {
      key: "title",
      source: "es",
      missing: [],
      outdated: [],
      suggestions: {},
    } as const;
    const { translations, error } = await drafts.loadEach([title, place], async ([text]) => {
      if (text?.key === "location") throw failure;
      return [{ ...answer, missing: [], outdated: [] }];
    });
    expect(translations.map((item) => item.key)).toEqual(["title"]);
    expect(error).toBe(failure);
  });

  it("groups a long form into a few requests", async () => {
    const texts = Array.from({ length: 200 }, (_, index) => ({ ...title, key: String(index) }));
    let requests = 0;
    const { translations } = await new TranslationDrafts().loadEach(texts, async (group) => {
      requests += 1;
      return group.map(({ key }) => ({
        key,
        source: "es",
        missing: [],
        outdated: [],
        suggestions: {},
      }));
    });
    expect(requests).toBeLessThanOrEqual(6);
    expect(translations.map((item) => item.key)).toEqual(texts.map((text) => text.key));
  });
});
