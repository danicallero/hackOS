import { LOGISTICS_SECTION_KEY } from "@hackos/shared/applications";
import type { FormSection, TemplateField } from "./forms.js";
import type { I18nText } from "./questions.js";

export const LOCALES = ["es", "en", "gl"] as const;

interface IntoleranceOption {
  id: number;
  label: I18nText;
}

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

const isLogisticsSection = (section: FormSection) => section.key === LOGISTICS_SECTION_KEY;

/** H11: Logistics keeps the place the builder gave it, or comes last. */
export function withLogisticsSection(
  sections: FormSection[],
  hasLogisticsFields: boolean,
): FormSection[] {
  if (!hasLogisticsFields) return sections.filter((section) => !isLogisticsSection(section));
  return sections.some(isLogisticsSection)
    ? sections.map((section) => (isLogisticsSection(section) ? LOGISTICS_SECTION : section))
    : [...sections, LOGISTICS_SECTION];
}

/** H11: last is the default place, so storing it would pin Logistics above later sections. */
export function storedSections<T extends FormSection>(sections: T[]): T[] {
  const last = sections.at(-1);
  return last && isLogisticsSection(last) ? sections.slice(0, -1) : sections;
}

/** Mirrors the API's `enrichTemplate`: the public form endpoint serves the raw template. */
export function enrichTemplate<Field extends { key: string }>(
  askShirtSize: boolean,
  askFoodIntolerances: boolean,
  template: Field[],
  intolerances: IntoleranceOption[],
  shirtSizes: string[],
): (Field | TemplateField)[] {
  let out: (Field | TemplateField)[] = template;
  if (askShirtSize && !out.some((f) => f.key === "shirt_size"))
    out = [...out, shirtSizeField(shirtSizes)];
  if (askFoodIntolerances && !out.some((f) => f.key === "food_intolerances"))
    out = [...out, ...foodIntoleranceFields(intolerances)];
  return out;
}
