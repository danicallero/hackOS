import type { CampaignDesign } from "@hackos/shared/campaign-design";
import type { CampaignFormat, CampaignFormatId } from "@hackos/shared/campaign-render";
import type { CampaignTemplateSpec } from "@hackos/shared/campaign-templates";
import type { Language } from "@hackos/shared/locale";
import type { BrandAsset, BrandStage } from "../brand/library.js";

export interface TemplateInput {
  formatId: CampaignFormatId;
  format: CampaignFormat;
  locale: Language;
  fields: Record<string, string>;
  /** The request's images by name; draw them through `brand.use`, like brand art. */
  images: Readonly<Record<string, BrandAsset>>;
  /** Only for the `design` template, which draws nothing else. */
  design?: CampaignDesign;
  /** Brand files go through it, so the composition only links copies inside its folder. */
  brand: BrandStage;
}

/**
 * A template returns the whole composition as one HTML string: fonts and images come
 * from the brand library, never from a path next to the compiled file, so the same code
 * works from `tsx`, a bundle or a container (#1258, #1561). What it takes is declared in
 * `CAMPAIGN_TEMPLATES`, which the API reads too.
 */
export interface CampaignTemplate extends CampaignTemplateSpec {
  durationSeconds: number;
  /** The moment a still is taken from, once every entrance has settled. */
  stillAtSeconds: number;
  /** Made-up values the template lab opens with (docs/features/campaign-render.md § Template lab). */
  sampleFields?: Readonly<Record<string, string>>;
  compose(input: TemplateInput): string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}
