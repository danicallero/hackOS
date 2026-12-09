import { FIELD_ERROR_REASONS } from "@hackos/shared/error-reasons";
import {
  MAX_IMAGES_PER_FIELD,
  type TemplateField,
  templateFieldSchema,
} from "@hackos/shared/forms";
import { describe, expect, it } from "vitest";
import { validateResponses } from "../src/lib/form-validation.js";

const label = { es: "Campo", gl: "Campo", en: "Field" };

function reasonsFor(field: Partial<TemplateField>, value: unknown) {
  try {
    validateResponses([{ key: "f", label, required: false, ...field } as TemplateField], {
      f: value,
    });
  } catch (err) {
    return (err as { details?: { fieldReasons?: Record<string, string> } }).details?.fieldReasons;
  }
  return undefined;
}

describe("form answer reasons (H11, H16, #996)", () => {
  it("gives photo lists stable reasons", () => {
    expect(reasonsFor({ kind: "images" }, "one.png")).toEqual({
      f: FIELD_ERROR_REASONS.MUST_BE_IMAGE_LIST,
    });
    const tooMany = Array.from({ length: MAX_IMAGES_PER_FIELD + 1 }, (_, i) => `${i}.png`);
    expect(reasonsFor({ kind: "images" }, tooMany)).toEqual({
      f: FIELD_ERROR_REASONS.TOO_MANY_IMAGES,
    });
  });

  it("rejects a pattern that does not compile when the template is saved", () => {
    const field = { key: "f", label, kind: "text" };
    expect(templateFieldSchema.safeParse({ ...field, validation: { pattern: "(" } }).success).toBe(
      false,
    );
    expect(
      templateFieldSchema.safeParse({ ...field, validation: { pattern: "^a+$" } }).success,
    ).toBe(true);
  });

  it("reports an already stored broken pattern as a field error, not a crash", () => {
    expect(reasonsFor({ kind: "text", validation: { pattern: "(" } }, "a")).toEqual({
      f: FIELD_ERROR_REASONS.INVALID_FORMAT,
    });
  });
});

describe("form answer kind checks (H11, H12, H56)", () => {
  const options = [{ value: "a", label }];
  const city = { city: "Vigo", province: "Pontevedra", country: "España" };
  const text = (validation: TemplateField["validation"]) => ({ kind: "text" as const, validation });
  const cases: [string, Partial<TemplateField>, unknown, string | undefined][] = [
    ["number ok", { kind: "number" }, 3, undefined],
    ["number wrong type", { kind: "number" }, "3", "MUST_BE_NUMBER"],
    ["number below min", { kind: "number", validation: { min: 5 } }, 3, "TOO_SMALL"],
    ["number above max", { kind: "number", validation: { max: 5 } }, 9, "TOO_LARGE"],
    ["phone ok", { kind: "phone" }, "+34 600 000 000", undefined],
    ["phone bad", { kind: "phone" }, "abc", "MUST_BE_PHONE"],
    ["birth year ok", { kind: "birth_year" }, 2000, undefined],
    ["birth year fractional", { kind: "birth_year" }, 2000.5, "MUST_BE_BIRTH_YEAR"],
    ["birth year future", { kind: "birth_year" }, 9999, "MUST_BE_BIRTH_YEAR"],
    [
      "birth year too young",
      { kind: "birth_year", validation: { min_age: 18 } },
      new Date().getFullYear(),
      "BIRTH_YEAR_TOO_RECENT",
    ],
    ["checkbox wrong type", { kind: "checkbox" }, "yes", "MUST_BE_BOOLEAN"],
    ["required checkbox unticked", { kind: "checkbox", required: true }, false, "REQUIRED"],
    ["optional checkbox unticked", { kind: "checkbox" }, false, undefined],
    ["library ok", { kind: "library" }, ["x"], undefined],
    ["library blank item", { kind: "library" }, ["x", " "], "MUST_BE_ARRAY"],
    ["library not array", { kind: "library" }, "x", "MUST_BE_ARRAY"],
    ["multiselect ok", { kind: "multiselect", options }, ["a"], undefined],
    ["multiselect not array", { kind: "multiselect", options }, "a", "MUST_BE_ARRAY"],
    ["multiselect unknown", { kind: "multiselect", options }, ["z"], "INVALID_OPTION"],
    [
      "multiselect too few",
      { kind: "multiselect", options, validation: { min_selected: 2 } },
      ["a"],
      "TOO_FEW_SELECTED",
    ],
    [
      "multiselect too many",
      { kind: "multiselect", options, validation: { max_selected: 1 } },
      ["a", "a"],
      "TOO_MANY_SELECTED",
    ],
    ["select unknown", { kind: "select", options }, "z", "INVALID_OPTION"],
    ["file not string", { kind: "file" }, 1, "MUST_BE_STRING"],
    ["university numeric string", { kind: "university" }, "12", undefined],
    ["university bad", { kind: "university" }, "x1", "MUST_BE_UNIVERSITY_ID"],
    ["degree bad", { kind: "degree" }, true, "MUST_BE_DEGREE_ID"],
    ["city ok", { kind: "city" }, city, undefined],
    ["city blank province", { kind: "city" }, { ...city, province: " " }, "MUST_BE_CITY"],
    ["city array", { kind: "city" }, [city], "MUST_BE_CITY"],
    ["text not string", { kind: "text" }, 1, "MUST_BE_STRING"],
    ["text too short", text({ min_length: 3 }), "ab", "TOO_SHORT"],
    ["text too long", text({ max_length: 1 }), "ab", "TOO_LONG"],
    [
      "text contains",
      text({ text_condition: "contains", text_value: "x" }),
      "ab",
      "MUST_CONTAIN_TEXT",
    ],
    [
      "text not_contains",
      text({ text_condition: "not_contains", text_value: "a" }),
      "ab",
      "MUST_NOT_CONTAIN_TEXT",
    ],
    ["text email", text({ text_condition: "email" }), "ab", "INVALID_EMAIL"],
    ["text url", text({ text_condition: "url" }), "ab", "INVALID_URL"],
    ["text email ok", text({ text_condition: "email" }), "a@b.co", undefined],
  ];

  it.each(cases)("%s", (_name, field, value, reason) => {
    const expected =
      reason === undefined
        ? undefined
        : FIELD_ERROR_REASONS[reason as keyof typeof FIELD_ERROR_REASONS];
    expect(reasonsFor(field, value)?.f).toBe(expected);
  });

  it("flags a non-boolean sponsor-share consent only on shareable files", () => {
    const shareable = {
      key: "f",
      label,
      kind: "file",
      required: false,
      shareable_with_sponsors: true,
    } as TemplateField;
    const plain = { ...shareable, shareable_with_sponsors: false } as TemplateField;
    const answers = { f: "k", f__shared_with_sponsors: "yes" };
    expect(() => validateResponses([shareable], answers)).toThrow();
    expect(() => validateResponses([plain], answers)).not.toThrow();
  });
});
