import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import type { CampaignPiecePreview } from "@hackos/shared/campaign-render";
import type { ComposedPiece } from "../render.js";

const TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/** HyperFrames adds the text rule to every page it draws; without it letters land elsewhere. */
const HEAD = `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:" />
    <style>html { text-rendering: geometricPrecision; }</style>`;

/** The HTML a render would play, with its files inside so it opens anywhere. */
export async function previewOf({
  html,
  stage,
  template,
}: ComposedPiece): Promise<CampaignPiecePreview> {
  const files = new Map<string, string>();
  for (const [name, path] of stage.files()) {
    const type = TYPES[extname(name)];
    if (!type) throw new Error(`No known type for ${name}`);
    files.set(name, `data:${type};base64,${(await readFile(path)).toString("base64")}`);
  }
  // Only where the page links a file: a text could spell the name of one.
  const whole = html.replace(
    /(src="|url\(")(assets\/[^"]+)"/g,
    (link, start: string, name: string) => (files.has(name) ? `${start}${files.get(name)}"` : link),
  );
  return { html: whole.replace("<head>", HEAD), stillAtSeconds: template.stillAtSeconds };
}
