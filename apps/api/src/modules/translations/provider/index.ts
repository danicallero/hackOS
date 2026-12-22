import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { config } from "../../../config.js";
import { ServiceUnavailableError } from "../../../runtime/errors.js";
import { translateViaGoogle } from "./google.js";
import { translateViaLibreTranslate } from "./libretranslate.js";
import { providerFailure } from "./request.js";

/**
 * H50: translation is optional, so callers must keep working with manual entry and this reports
 * availability instead of throwing on import.
 */
export function isTranslationAvailable(): boolean {
  return config.TRANSLATE_PROVIDER === "libretranslate"
    ? Boolean(config.LIBRETRANSLATE_URL)
    : Boolean(config.GOOGLE_TRANSLATE_API_KEY);
}

export function assertTranslationAvailable(): void {
  if (!isTranslationAvailable())
    throw new ServiceUnavailableError(
      "Automatic translation is not configured on this deployment",
      { code: ERROR_REASONS.TRANSLATION_UNAVAILABLE },
    );
}

export const emptyTranslation = () =>
  providerFailure(config.TRANSLATE_PROVIDER, "empty translation");

// Google v2 takes at most 128 texts and recommends 5000 characters per request.
const MAX_BATCH_TEXTS = 100;
const MAX_BATCH_CHARACTERS = 5000;
const PARALLEL_BATCHES = 4;

function batches(texts: string[]): string[][] {
  const result: string[][] = [];
  let size = 0;
  for (const text of texts) {
    const current = result.at(-1);
    if (current && current.length < MAX_BATCH_TEXTS && size + text.length <= MAX_BATCH_CHARACTERS) {
      current.push(text);
      size += text.length;
    } else {
      result.push([text]);
      size = text.length;
    }
  }
  return result;
}

function sendBatch(
  texts: string[],
  source: Language | "auto",
  target: Language,
  format: "text" | "html",
): Promise<string[]> {
  return config.TRANSLATE_PROVIDER === "libretranslate"
    ? translateViaLibreTranslate(
        texts,
        target,
        source,
        format,
        config.LIBRETRANSLATE_URL as string,
        config.LIBRETRANSLATE_API_KEY,
      )
    : translateViaGoogle(texts, target, source, format, config.GOOGLE_TRANSLATE_API_KEY as string);
}

export async function translateTexts(
  texts: string[],
  source: Language | "auto",
  target: Language,
  format: "text" | "html",
): Promise<string[]> {
  assertTranslationAvailable();
  const pending = batches(texts);
  const results: string[] = [];
  for (let start = 0; start < pending.length; start += PARALLEL_BATCHES) {
    const group = pending.slice(start, start + PARALLEL_BATCHES);
    const answers = await Promise.all(
      group.map((batch) => sendBatch(batch, source, target, format)),
    );
    answers.forEach((answer, index) => {
      if (answer.length !== group[index]?.length)
        throw providerFailure(config.TRANSLATE_PROVIDER, "unexpected number of translations");
      results.push(...answer);
    });
  }
  return results;
}
