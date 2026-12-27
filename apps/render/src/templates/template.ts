import type {
  CampaignFormat,
  CampaignFormatId,
  CampaignPublicFact,
} from "@hackos/shared/campaign-render";
import type { Language } from "@hackos/shared/locale";
import type { BrandAsset, BrandStage } from "../brand/library.js";

export interface TemplateInput {
  formatId: CampaignFormatId;
  format: CampaignFormat;
  locale: Language;
  fields: Record<string, string>;
  /** The request's images by name; draw them through `brand.use`, like brand art. */
  images: Readonly<Record<string, BrandAsset>>;
  /** Brand files go through it, so the composition only links copies inside its folder. */
  brand: BrandStage;
}

/**
 * A template returns the whole composition as one HTML string: fonts and images come
 * from the brand library, never from a path next to the compiled file, so the same code
 * works from `tsx`, a bundle or a container (#1258, #1561).
 */
export interface CampaignTemplate {
  id: string;
  /** Raise it whenever the output changes, so a stored result can be reproduced. */
  version: number;
  durationSeconds: number;
  /** The moment a still is taken from, once every entrance has settled. */
  stillAtSeconds: number;
  requiredFields: readonly string[];
  optionalFields: readonly string[];
  /** Images the request must or can bring (`--image name=path`); none when left out. */
  requiredImages?: readonly string[];
  optionalImages?: readonly string[];
  /** Made-up values the template lab opens with (docs/campaign-render.md § Template lab). */
  sampleFields?: Readonly<Record<string, string>>;
  /** Tighter than the request's 500 characters where the layout only fits so much text. */
  fieldMaxLength?: Readonly<Record<string, number>>;
  /** Fields that choose between set values instead of showing words. */
  fieldValues?: Readonly<Record<string, readonly string[]>>;
  /**
   * What the piece tells the public just by existing (H60). The request has to say it is
   * already public (`confirmedPublic`), or there is no render.
   */
  reveals?: readonly CampaignPublicFact[];
  /** The same, only when the request fills the field. */
  fieldReveals?: Readonly<Record<string, CampaignPublicFact>>;
  /** Fields that are not free text: what they must match, and how the refusal says it. */
  fieldRules?: Readonly<Record<string, { pattern: RegExp; hint: string }>>;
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
