import { expect, it } from "vitest";
import {
  applyReviewedTexts,
  contentFieldLabel,
  type ReviewedText,
  reviewTextsOf,
} from "./translations";

const approved = (key: string, text: string): ReviewedText => ({
  key,
  source: "es",
  sourceText: "Talla",
  target: "en",
  previousText: "",
  text,
});

it("applies approved texts and skips those removed meanwhile (H50)", () => {
  const form = { fields: [{ label: { es: "Talla", gl: "", en: "" } }] };
  expect(reviewTextsOf(form, (key) => key)).toEqual([
    { key: "fields/0/label", label: "labelField", values: form.fields[0]?.label },
  ]);
  expect(
    applyReviewedTexts(form, [approved("fields/0/label", "Size"), approved("fields/1/label", "x")]),
  ).toEqual({ fields: [{ label: { es: "Talla", gl: "", en: "Size" } }] });
});

it("names options apart from the question they belong to (H50)", () => {
  expect(contentFieldLabel("template/3/options/0/label")).toBe("optionApplicantLabel");
  expect(contentFieldLabel("template/3/label")).toBe("labelField");
});
