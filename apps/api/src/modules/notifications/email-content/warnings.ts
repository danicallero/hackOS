import type { EmailContentWarning, EmailContentWarningCode } from "@hackos/shared/email-content";

const MAX_DETAILED = 50;
const DETAIL_LENGTH = 80;

const keyOf = (code: string, detail = "") => `${code} ${detail}`;

/** One entry per code and detail; past the maximum they are still counted, without the detail. */
export class Warnings {
  private readonly entries = new Map<string, EmailContentWarning>();

  add(code: EmailContentWarningCode, detail = ""): void {
    const shown = oneLine(detail.slice(0, DETAIL_LENGTH)).trim();
    if (this.count(code, shown)) return;
    if (this.entries.size < MAX_DETAILED) this.create(code, shown);
    else if (!this.count(code)) this.create(code);
  }

  list(): EmailContentWarning[] {
    return [...this.entries.values()];
  }

  private count(code: EmailContentWarningCode, detail?: string): boolean {
    const entry = this.entries.get(keyOf(code, detail));
    if (entry) entry.count++;
    return entry !== undefined;
  }

  private create(code: EmailContentWarningCode, detail?: string): void {
    this.entries.set(keyOf(code, detail), { code, ...(detail && { detail }), count: 1 });
  }
}

/** Keeps no-break spaces, which are written on purpose. */
export function oneLine(value: string): string {
  return value.replace(/[ \p{Cc}\u2028\u2029]+/gu, " ").replace(/\p{Cs}/gu, "\uFFFD");
}
