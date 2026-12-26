import { normalizeNfcUid } from "@/lib/nfc-uid";

const HARDWARE_UID = /^[0-9A-F]{2}(?:[:\s-]?[0-9A-F]{2}){6}$/i;
// Badges and `STAND-` tags are stored in upper case. A ticket is 43 mixed-case characters
// and a tag link has a slash: the server compares both exactly.
const UPPER_CASE_CODE = /^[A-Z0-9-]{1,32}$/i;

/** H22-H26, #935: the code a person typed or pasted, as the server stores it. */
export function typedCode(value: string | undefined): string {
  const code = (value ?? "").trim();
  if (HARDWARE_UID.test(code)) return normalizeNfcUid(code);
  return UPPER_CASE_CODE.test(code) ? code.toUpperCase() : code;
}
