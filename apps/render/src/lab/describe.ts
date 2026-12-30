import { CAMPAIGN_DESIGN_TEMPLATE } from "@hackos/shared/campaign-design";
import {
  CAMPAIGN_FORMATS,
  type CampaignFormat,
  type CampaignPublicFact,
} from "@hackos/shared/campaign-render";
import { LANGS, type Language } from "@hackos/shared/locale";
import { VIDEO_FPS } from "../engine.js";
import type { CampaignTemplate } from "../templates/template.js";

export interface LabField {
  name: string;
  required: boolean;
  maxLength: number | null;
  /** The only values it takes; null when it is free text. */
  values: readonly string[] | null;
  sample: string;
  /** What filling it tells the public. */
  reveals: CampaignPublicFact | null;
}

export interface LabImage {
  name: string;
  required: boolean;
}

export interface LabTemplate {
  id: string;
  fields: LabField[];
  images: LabImage[];
  reveals: readonly CampaignPublicFact[];
  stillAtSeconds: number;
  durationSeconds: number;
}

export interface LabCatalog {
  templates: LabTemplate[];
  formats: Record<string, CampaignFormat>;
  locales: readonly Language[];
  framesPerSecond: number;
}

/** "infoLabel" becomes "Info label", so a template without samples opens with words in it. */
function wordsOf(name: string): string {
  const words = name.replace(/[A-Z0-9]/g, (character) => ` ${character.toLowerCase()}`);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function sampleOf(template: CampaignTemplate, name: string): string {
  if (template.sampleFields) return template.sampleFields[name] ?? "";
  if (!template.requiredFields.includes(name)) return "";
  return template.fieldValues?.[name]?.[0] ?? wordsOf(name);
}

/** Everything the form needs, from what the template declares: the lab knows none by name. */
export function describeTemplate(template: CampaignTemplate): LabTemplate {
  const { requiredFields, optionalFields, requiredImages = [], optionalImages = [] } = template;
  return {
    id: template.id,
    fields: [...requiredFields, ...optionalFields].map((name) => ({
      name,
      required: requiredFields.includes(name),
      maxLength: template.fieldMaxLength?.[name] ?? null,
      values: template.fieldValues?.[name] ?? null,
      sample: sampleOf(template, name),
      reveals: template.fieldReveals?.[name] ?? null,
    })),
    images: [...requiredImages, ...optionalImages].map((name) => ({
      name,
      required: requiredImages.includes(name),
    })),
    reveals: template.reveals ?? [],
    stillAtSeconds: template.stillAtSeconds,
    durationSeconds: template.durationSeconds,
  };
}

/** Without `design`, whose form is the editor of hackOS. */
export const describeCatalog = (templates: Iterable<CampaignTemplate>): LabCatalog => ({
  templates: [...templates]
    .filter(({ id }) => id !== CAMPAIGN_DESIGN_TEMPLATE)
    .map(describeTemplate),
  formats: CAMPAIGN_FORMATS,
  locales: LANGS,
  framesPerSecond: VIDEO_FPS,
});
