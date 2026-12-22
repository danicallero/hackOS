import { AsYouType, type CountryCode, parsePhoneNumberFromString } from "libphonenumber-js/min";

/** Country assumed for numbers typed without an international prefix. */
export const DEFAULT_PHONE_COUNTRY: CountryCode = "ES";

/** The number is checked for format only, never verified. */
export function normalizePhone(
  raw: string,
  country: CountryCode = DEFAULT_PHONE_COUNTRY,
): string | null {
  const parsed = parsePhoneNumberFromString(raw.trim(), country);
  return parsed?.isValid() ? parsed.number : null;
}

export function formatPhoneAsYouType(
  raw: string,
  country: CountryCode = DEFAULT_PHONE_COUNTRY,
): string {
  return new AsYouType(country).input(raw);
}

export function formatPhoneInternational(raw: string): string {
  return parsePhoneNumberFromString(raw)?.formatInternational() ?? raw;
}
