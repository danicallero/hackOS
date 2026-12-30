import type { CampaignFormatId, CampaignRenderOutput } from "@hackos/shared/campaign-render";
import {
  CAMPAIGN_TEMPLATES,
  type CampaignTemplateId,
  campaignTemplate,
} from "@hackos/shared/campaign-templates";
import type { CampaignRenderProblem } from "@hackos/shared/campaigns";
import type { Translate } from "@/lib/i18n";

/**
 * #1420: the names people read for what a template takes. They live only in the locale files, as
 * `campaignField_<name>` and so on: the key is built from the declared names, so typecheck fails
 * here when a new template, field, image or set value has no copy.
 */
type Spec = (typeof CAMPAIGN_TEMPLATES)[CampaignTemplateId];
type Listed<Template, Key extends string> = Template extends {
  readonly [K in Key]: readonly (infer Name extends string)[];
}
  ? Name
  : never;
type TemplateField = Listed<Spec, "requiredFields"> | Listed<Spec, "optionalFields">;
type TemplateImage = Listed<Spec, "requiredImages"> | Listed<Spec, "optionalImages">;
type ValuesOf<Fields> = {
  [Name in keyof Fields & string]: Fields[Name] extends readonly (infer Value extends string)[]
    ? `${Name}_${Value}`
    : never;
}[keyof Fields & string];
type TemplateValue = Spec extends infer Template
  ? Template extends { readonly fieldValues: infer Fields }
    ? ValuesOf<Fields>
    : never
  : never;

/** A name the template no longer declares, in an old version, has no copy: it shows as it is. */
const declared = (part: "Fields" | "Images", name: string) =>
  Object.keys(CAMPAIGN_TEMPLATES).some((id) => {
    const template = campaignTemplate(id);
    return [
      ...(template?.[`required${part}`] ?? []),
      ...(template?.[`optional${part}`] ?? []),
    ].includes(name);
  });

export const templateName = (id: string, t: Translate): string =>
  campaignTemplate(id) ? t(`campaignTemplate_${id as CampaignTemplateId}`) : id;

/** The layers of a piece laid out by hand are told apart by their number. */
const layerNumber = (kind: "text" | "image", name: string) =>
  new RegExp(`^${kind}(\\d+)$`).exec(name)?.[1];

export function fieldName(name: string, t: Translate): string {
  if (declared("Fields", name)) return t(`campaignField_${name as TemplateField}`);
  const number = layerNumber("text", name);
  return number ? t("campaignDesignTextNumber", { number }) : name;
}

export function imageName(name: string, t: Translate): string {
  if (declared("Images", name)) return t(`campaignImage_${name as TemplateImage}`);
  const number = layerNumber("image", name);
  return number ? t("campaignDesignImageNumber", { number }) : name;
}

/** Words are shown as they were written; only a set value has a name of its own. */
export function valueName(templateId: string, field: string, value: string, t: Translate): string {
  const isSetValue = campaignTemplate(templateId)?.fieldValues?.[field]?.includes(value);
  const name = `${field}_${value}` as TemplateValue;
  return isSetValue ? t(`campaignValue_${name}`) : value;
}

export const formatName = (format: CampaignFormatId, t: Translate): string =>
  t(`campaignFormat_${format}`);

export const outputName = (output: CampaignRenderOutput, t: Translate): string =>
  t(`campaignOutput_${output}`);

export const problemText = ({ reason, max }: CampaignRenderProblem, t: Translate): string =>
  t(`campaignProblem_${reason}`, { max: max ?? 0 });
