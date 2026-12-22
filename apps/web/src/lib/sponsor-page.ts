import type { I18nText } from "@/lib/i18n";

/** `YYYY-MM-DD` (H71, H73). */
export type SponsorPage = { body: I18nText; shared: boolean; dueDate: string | null };
export type SponsorPageKey = "challenges" | "merch" | "schedule";
