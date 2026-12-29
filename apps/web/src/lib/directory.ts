import type { I18nText } from "@hackos/shared/questions";
import { API_URL } from "./env";
import type { MessageKey } from "./i18n";

/** #934, #935, docs/features/public-profile.md. */

export const SOCIAL_KINDS = [
  "linkedin",
  "github",
  "discord",
  "x",
  "instagram",
  "website",
  "other",
] as const;
export type SocialKind = (typeof SOCIAL_KINDS)[number];
export const SOCIALS_MAX = 6;

export interface SocialLink {
  kind: SocialKind;
  url: string;
  /** Shown instead of an address that says nothing, as Discord's. */
  name?: string;
}

export interface DirectoryEntry {
  helpTopics?: { id: number; name: string }[];
  userId: number;
  displayName: string;
  /** Authenticated API path (see `apiAssetUrl`), never a public bucket URL. */
  photoUrl: string | null;
  /** Highest visible role (H8); absent from the lists that name it themselves. */
  roleName?: string | null;
  headline: string | null;
  bio: string | null;
  locationNote: string | null;
  socials: SocialLink[];
  /** Only while the person shares their CV. */
  cvUrl: string | null;
  projects: {
    kind: "project" | "workGroup";
    id: number;
    name: string;
    /** Published challenges only. */
    challengeIds?: number[];
  }[];
  challenges: { id: number; name: string }[];
  /** H48. */
  activities?: {
    id: number;
    title: string;
    startsAt: string;
    endsAt: string;
    location: string | null;
    locationI18n?: I18nText | null;
  }[];
  enterprises?: {
    id: number;
    name: string;
    logoUrl: string | null;
    logoNegativeUrl?: string | null;
  }[];
  photoColor?: string | null;
}

export function personCompanies(entry: Pick<DirectoryEntry, "enterprises">) {
  return entry.enterprises ?? [];
}

export const SOCIAL_LABEL: Record<SocialKind, MessageKey> = {
  linkedin: "socialLinkedin",
  github: "socialGithub",
  discord: "socialDiscord",
  x: "socialX",
  instagram: "socialInstagram",
  website: "socialWebsite",
  other: "socialOther",
};

/** The API checks access on every request for these private files. */
export function apiAssetUrl(path: string): string {
  return /^(https?:\/\/|data:)/i.test(path) ? path : `${API_URL}${path}`;
}

export function socialLinkText(url: string): string {
  try {
    const parsed = new URL(url);
    const path = `${parsed.pathname}${parsed.search}`.replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url;
  }
}
