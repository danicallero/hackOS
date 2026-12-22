import { providerRequest } from "./request.js";

/** H50 */
export async function translateViaLibreTranslate(
  texts: string[],
  target: string,
  source: string,
  format: "text" | "html",
  url: string,
  apiKey?: string,
): Promise<string[]> {
  const body = await providerRequest<{ translatedText?: string | string[] }>(
    "LibreTranslate",
    `${url.replace(/\/$/, "")}/translate`,
    { q: texts, target, source, format, api_key: apiKey },
  );
  return [body.translatedText ?? []].flat();
}
