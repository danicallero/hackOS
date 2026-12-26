import type { CampaignFormat, CampaignFormatId } from "@hackos/shared/campaign-render";
import type { Language } from "@hackos/shared/locale";

export interface TemplateInput {
  formatId: CampaignFormatId;
  format: CampaignFormat;
  locale: Language;
  fields: Record<string, string>;
}

/**
 * A template returns the whole composition as one HTML string: fonts and images come
 * inline or from the registry, never from a path next to the compiled file, so the
 * same code works from `tsx`, a bundle or a container (#1258, #1561).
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
