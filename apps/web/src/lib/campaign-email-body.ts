import type { EmailContentFormat } from "@hackos/shared/email-content";
import type { Selection, TextEdit } from "@hackos/shared/markdown-edit";

const HTML_ENTITIES: Record<string, string> = { "&": "&amp;", '"': "&quot;", "<": "&lt;" };

function imageSource(format: EmailContentFormat, assetId: number, alt: string): string {
  if (format === "html") {
    const escaped = alt.replace(/[&"<]/g, (character) => HTML_ENTITIES[character] as string);
    return `<img src="asset:${assetId}" alt="${escaped}">`;
  }
  return `![${alt.replace(/[\\[\]*_`<&]/g, String.raw`\$&`)}](asset:${assetId})`;
}

/** In a paragraph of its own, as an email shows it, with the cursor ready to go on writing. */
export function insertEmailImage(
  text: string,
  { start, end }: Selection,
  { format, assetId, alt }: { format: EmailContentFormat; assetId: number; alt: string },
): TextEdit {
  const before = text.slice(0, start).trimEnd();
  const after = text.slice(end).trimStart();
  const written = `${before && `${before}\n\n`}${imageSource(format, assetId, alt)}\n\n`;
  return { text: written + after, selection: { start: written.length, end: written.length } };
}

export const showsImage = (body: string, assetId: number): boolean =>
  new RegExp(String.raw`asset:${assetId}(?!\d)`).test(body);
