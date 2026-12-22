import { describe, expect, it } from "vitest";
import {
  collectLocalizedTexts,
  filledLanguages,
  reviewedPairSchema,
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
