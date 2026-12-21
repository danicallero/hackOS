import { assertOkResponse } from "../channels/http.js";

/** H50 */
export async function translateViaGoogle(
  texts: string[],
  target: string,
  source: string,
  apiKey: string,
): Promise<string[]> {
  // Google v2 rejects "auto": omit the field to auto-detect.
  const requestBody: Record<string, unknown> = { q: texts, target, format: "text" };
  if (source !== "auto") requestBody.source = source;
  const res = await fetch(
    `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(requestBody),
    },
  );
  await assertOkResponse(res, "Google Translate");
  const body = (await res.json()) as {
    data: { translations: { translatedText: string }[] };
  };
  return body.data.translations.map((t) => t.translatedText);
}
