import type { ScoringMode } from "@hackos/shared/judging-scores";
import type { I18nText, Question } from "@hackos/shared/questions";
import type { Tone } from "@/lib/tones";
import type { Language } from "@/lib/types";

export type Visibility = "visible" | "hidden";

export interface Prize {
  name: string;
  link?: string | null;
}

export type TranslatedText = string | I18nText | Partial<Record<string, string>>;

export interface Challenge {
  id: number;
  title: TranslatedText;
  title_i18n: I18nText | null;
  description: TranslatedText;
  description_i18n: I18nText | null;
  criteria: TranslatedText | null;
  criteria_i18n: I18nText | null;
  prizes: Prize[] | null;
  /** Never public (H71). */
  observations?: string;
  judging_panel_criteria: Question[] | null;
  scoring: ScoringMode;
  /** H39. */
  target_seconds_per_team: number | null;
  /** H39: its own target, or the one its queue applies while it has none. */
  presentation_seconds: number;
  preparation_seconds: number;
  /** H46: its queue's. */
  max_in_waiting_area: number | null;
  queue?: { id: number; name: string; shared: boolean } | null;
  mandatory?: boolean;
  visibility: Visibility;
  available_from: string | null;
  /** H44: only on the single-challenge read. From then on only the weights of the form change. */
  evaluation_started?: boolean;
  /** Only on the single-challenge read. */
  enterprise?: {
    id: number;
    name: string;
    logoUrl: string | null;
    logoNegativeUrl: string | null;
  };
  /** Joined by the list endpoints. */
  enterprise_name?: string | null;
  enterprise_id?: number;
  created_at: string;
  updated_at: string;
}

/** H71. */
export type SharedChallenge = Pick<
  Challenge,
  "id" | "title" | "title_i18n" | "description" | "description_i18n" | "prizes" | "observations"
> & { enterpriseId: number; enterpriseName: string };

export function visibilityTone(v: Visibility): Tone {
  return v === "visible" ? "success" : "neutral";
}

export function textForDisplay(
  value: TranslatedText | null | undefined,
  language?: Language,
): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  const preferred = language && value[language]?.trim();
  if (preferred) return preferred;
  return value.en || value.es || value.gl || Object.values(value)[0] || "";
}

export function textForSearch(value: TranslatedText | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return Object.values(value).join(" ");
}

export function isScheduled(availableFrom: string | null): boolean {
  if (!availableFrom) return false;
  const at = new Date(availableFrom);
  return !Number.isNaN(at.getTime()) && at.getTime() > Date.now();
}

export function asI18n(value: unknown, fallbackEn: string): I18nText {
  if (value && typeof value === "object") {
    const v = value as Partial<I18nText>;
    return { en: v.en ?? fallbackEn, es: v.es ?? "", gl: v.gl ?? "" };
  }
  return { en: fallbackEn, es: "", gl: "" };
}

/** A language left blank stays blank, so it can still be told apart and translated (H50). */
export function trimmedI18n(value: Partial<I18nText>): I18nText {
  return {
    en: value.en?.trim() ?? "",
    es: value.es?.trim() ?? "",
    gl: value.gl?.trim() ?? "",
  };
}

/**
 * H55: by sponsor association, never the single-priority `role`, which collapses
 * multi-role accounts.
 */
export function canAccessSponsorWorkspace(canAdmin: boolean, isSponsorRep: boolean): boolean {
  return canAdmin || isSponsorRep;
}

/** H45. */
type ChallengeState = "draft" | "scheduled" | "public";

export function challengeState(
  challenge: Pick<Challenge, "visibility" | "available_from">,
): ChallengeState {
  if (challenge.visibility === "visible") return "public";
  if (isScheduled(challenge.available_from)) return "scheduled";
  return "draft";
}

/** H44. */
type ChallengeNextAction = "addDescription" | "addCriteria" | "addPrize" | "schedulePublish" | null;

export function challengeNextAction(
  challenge: Challenge,
  /**
   * The organisation publishes; a representative is never offered it, nor public
   * content once revealed (H44, H45).
   */
  canPublish = true,
): ChallengeNextAction {
  const contentOpen = canPublish || challenge.visibility !== "visible";
  if (contentOpen && !textForDisplay(challenge.description).trim()) return "addDescription";
  if (contentOpen && !textForDisplay(challenge.criteria).trim()) return "addCriteria";
  if (contentOpen && (!challenge.prizes || challenge.prizes.length === 0)) return "addPrize";
  if (canPublish && challengeState(challenge) === "draft") return "schedulePublish";
  return null;
}

/** H43/H44: enterprise names are unique, enforced by the API. */
export function filterChallengesForEnterprise(
  challenges: Challenge[],
  enterpriseName: string,
): Challenge[] {
  return challenges.filter((c) => c.enterprise_name === enterpriseName);
}
