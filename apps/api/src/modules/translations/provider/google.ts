import { providerRequest } from "./request.js";

/** H50 */
export async function translateViaGoogle(
  texts: string[],
  target: string,
  source: string,
  format: "text" | "html",
  apiKey: string,
): Promise<string[]> {
  // Google v2 rejects "auto": omit the field to auto-detect.
  const requestBody: Record<string, unknown> = { q: texts, target, format };
  if (source !== "auto") requestBody.source = source;
  const body = await providerRequest<{
    data?: { translations?: { translatedText: string }[] };
  }>(
    "Google Translate",
    `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
    requestBody,
  );
  return (body.data?.translations ?? []).map((item) => item.translatedText);
}
