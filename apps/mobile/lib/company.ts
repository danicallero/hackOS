import { apiFetch } from "./api";
import type { ScheduleItem } from "./schedule";

/** `GET /api/enterprises/:id/profile` (H44, H45, H59). */
export interface CompanyProfile {
  id: number;
  name: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  website: string | null;
  description: string | null;
  /** H44: per-language description; prefer it over `description` (see companyDescription). */
  descriptionTranslations?: Record<string, string>;
  representatives: {
    userId: number;
    name: string;
    firstName: string;
    surname: string | null;
    avatarUrl: string | null;
  }[];
  challenges: { id: number; title: string; summary: string | null }[];
  activities: ScheduleItem[];
}

/** H44. */
export function companyDescription(
  company: { description: string | null; descriptionTranslations?: Record<string, string> },
  language: string,
): string | null {
  return company.descriptionTranslations?.[language] || company.description || null;
}

/** H48. */
export interface ScheduleSpeaker {
  userId: number;
  name: string;
  firstName: string;
  surname: string | null;
  avatarUrl: string | null;
  /** Every company the speaker belongs to, oldest membership first. */
  enterprises: { id: number; name: string }[];
}

export interface CompanyRef {
  id: number;
  name: string;
  logoUrl: string | null;
}

export async function fetchCompanyProfile(id: number): Promise<CompanyProfile> {
  const profile = await apiFetch<CompanyProfile>(`/api/enterprises/${id}/profile`);
  return {
    ...profile,
    representatives: profile.representatives ?? [],
    challenges: profile.challenges ?? [],
    activities: profile.activities ?? [],
  };
}
