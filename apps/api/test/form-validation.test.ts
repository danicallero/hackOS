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
