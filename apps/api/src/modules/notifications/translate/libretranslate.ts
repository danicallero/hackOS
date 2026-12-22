import { assertOkResponse } from "../channels/http.js";

/** H50 */
export async function translateViaLibreTranslate(
  texts: string[],
  target: string,
  source: string,
  url: string,
  apiKey?: string,
): Promise<string[]> {
  const res = await fetch(`${url.replace(/\/$/, "")}/translate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ q: texts, target, source, format: "text", api_key: apiKey }),
  });
  await assertOkResponse(res, "LibreTranslate");
  const body = (await res.json()) as { translatedText: string | string[] };
  return Array.isArray(body.translatedText) ? body.translatedText : [body.translatedText];
}
