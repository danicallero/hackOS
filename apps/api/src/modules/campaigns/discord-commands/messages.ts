import type { Language } from "@hackos/shared/locale";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { config } from "../../../config.js";
import { translateEmail } from "../../../lib/i18n.js";

export const ONLY_FOR_WHO_ASKED = 1 << 6;

/** https://docs.discord.com/developers/resources/message#embed-object-embed-limits */
const TITLE_LENGTH = 256;
const FIELD_LENGTH = 1024;

interface Shown {
  title?: string;
  description?: string;
  fields?: { name: string; value: string }[];
  link?: { label: string; path: string };
}

export const textIn =
  (language: Language) =>
  (key: string, vars: Record<string, unknown> = {}) =>
    translateEmail(`discord.${key}`, language, vars);

export function cut(text: string, length: number): string {
  const letters = Array.from(text);
  if (letters.length <= length) return text;
  return `${letters
    .slice(0, length - 1)
    .join("")
    .trimEnd()}…`;
}

/** A title that somebody wrote is not Markdown. */
export const plain = (text: string) => text.replace(/[\\*_~`|[\]<>]/g, String.raw`\$&`);

/** Whole blocks only: half a title helps nobody. */
export function fitLines(blocks: string[]): string {
  let text = "";
  for (const block of blocks) {
    const longer = text ? `${text}\n${block}` : block;
    if (longer.length > FIELD_LENGTH) break;
    text = longer;
  }
  return text || cut(blocks[0] ?? "", FIELD_LENGTH);
}

export const linkTo = (label: string, path: string) => ({
  type: 1,
  components: [
    { type: 2, style: 5, label, url: `${withoutTrailingSlashes(config.WEB_URL)}${path}` },
  ],
});

/** Notifies nobody, whatever its texts say. */
export function shown({ title, description, fields = [], link }: Shown) {
  return {
    content: "",
    embeds: [
      {
        ...(title && { title: cut(title, TITLE_LENGTH) }),
        ...(description && { description }),
        fields: fields.map(({ name, value }) => ({ name: cut(name, TITLE_LENGTH), value })),
      },
    ],
    components: link ? [linkTo(link.label, link.path)] : [],
    allowed_mentions: { parse: [] },
  };
}

export const said = (content: string, components: object[] = []) => ({
  ...{ content, components, allowed_mentions: { parse: [] } },
});
