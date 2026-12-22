import type { FormSection, TemplateField } from "@/lib/applications";
import type { I18nText } from "@/lib/types";

export const LOCALES = ["es", "en", "gl"] as const;

interface IntoleranceOption {
  id: number;
  label: I18nText;
}

/**
 * H11: synthetic, never stored. The `__` prefix cannot collide with builder-generated
 * section keys.
 */
export const LOGISTICS_SECTION_KEY = "__logistics__";

const LOGISTICS_SECTION: FormSection = {
  key: LOGISTICS_SECTION_KEY,
  title: { en: "Logistics", es: "Logística", gl: "Loxística" },
};

function shirtSizeField(sizes: string[]): TemplateField {
  return {
    key: "shirt_size",
    label: { en: "T-shirt size", es: "Talla de camiseta", gl: "Talla de camiseta" },
    kind: "select",
    required: true,
    options: sizes.map((s) => ({ value: s, label: { en: s, es: s, gl: s } })),
    section_key: LOGISTICS_SECTION_KEY,
  };
}

const FOOD_NOTES_FIELD: TemplateField = {
  key: "food_intolerance_notes",
  label: { en: "Dietary notes", es: "Notas dietéticas", gl: "Notas dietéticas" },
  kind: "textarea",
  required: false,
  section_key: LOGISTICS_SECTION_KEY,
};

function foodIntoleranceFields(intolerances: IntoleranceOption[]): TemplateField[] {
  return [
    {
      key: "food_intolerances",
      label: {
        en: "Dietary restrictions",
        es: "Restricciones dietéticas",
        gl: "Restricións dietéticas",
      },
      kind: "multiselect",
      required: false,
      options: intolerances.map((i) => ({ value: String(i.id), label: i.label })),
      section_key: LOGISTICS_SECTION_KEY,
    },
    FOOD_NOTES_FIELD,
  ];
}

/**
 * Mirrors `enrichTemplate` in the API's applications/service.ts so the builder
 * preview matches what applicants see.
 */
export function logisticsPreviewFields(
  askShirtSize: boolean,
  askFoodIntolerances: boolean,
  intolerances: IntoleranceOption[],
  shirtSizes: string[],
): TemplateField[] {
  const extra: TemplateField[] = [];
  if (askShirtSize) extra.push(shirtSizeField(shirtSizes));
  if (askFoodIntolerances) extra.push(...foodIntoleranceFields(intolerances));
  return extra;
}

export function withLogisticsSection(
  sections: FormSection[],
  hasLogisticsFields: boolean,
): FormSection[] {
  return hasLogisticsFields ? [...sections, LOGISTICS_SECTION] : sections;
}

/** Mirrors the API's `enrichTemplate`: the public form endpoint serves the raw template. */
export function enrichTemplate(
  askShirtSize: boolean,
  askFoodIntolerances: boolean,
  template: TemplateField[],
  intolerances: IntoleranceOption[],
  shirtSizes: string[],
): TemplateField[] {
  let out = template;
  if (askShirtSize && !out.some((f) => f.key === "shirt_size"))
    out = [...out, shirtSizeField(shirtSizes)];
  if (askFoodIntolerances && !out.some((f) => f.key === "food_intolerances"))
    out = [...out, ...foodIntoleranceFields(intolerances)];
  return out;
}
