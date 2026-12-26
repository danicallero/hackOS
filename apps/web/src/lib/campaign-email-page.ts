import type { CampaignEmailPreview } from "@hackos/shared/campaigns";

export type EmailScheme = "light" | "dark";

const DARK_QUERY = "@media (prefers-color-scheme: dark)";
const BOTH_SCHEMES = "color-scheme: light dark;";

/**
 * The email's page for a sandboxed frame: with one of its two color schemes, whichever the person
 * uses, and with the images of a draft, which only its own route gives, inside it.
 */
export function emailPage(
  html: string,
  scheme: EmailScheme,
  images: ReadonlyMap<string, string>,
): string {
  let page = html
    .replaceAll(DARK_QUERY, scheme === "dark" ? "@media all" : "@media not all")
    .replaceAll(BOTH_SCHEMES, `color-scheme: ${scheme};`);
  for (const [url, data] of images) page = page.replaceAll(url, () => data);
  return page;
}

/** The files of the delivery that the body really shows. */
export const shownImages = ({ html, images }: CampaignEmailPreview) =>
  images.filter(({ url }) => html.includes(url));

/** The addresses of the fonts the page asks for. */
export const linkedFonts = (html: string) => [
  ...new Set([...html.matchAll(/url\(([^)]+\.woff2)\)/g)].map(([, url]) => url as string)),
];
