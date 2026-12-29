import type { I18nText } from "@hackos/shared/questions";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { Image } from "expo-image";
import { getCurrentSessionCookie } from "./api";
import type { DiaryEntry } from "./diary";
import { editionHeaders } from "./edition";
import { API_URL } from "./env";
import type { MessageKey } from "./i18n";

export type SocialKind =
  | "linkedin"
  | "github"
  | "discord"
  | "x"
  | "instagram"
  | "website"
  | "other";

/** One opted-in person, exactly as `GET /api/directory/:userId` returns it (#934, #935). */
export interface DirectoryEntry {
  userId: number;
  displayName: string;
  photoUrl: string | null;
  headline: string | null;
  bio: string | null;
  locationNote: string | null;
  /** Highest visible role of the person (H8). */
  roleName?: string | null;
  /** `name` stands for an address that says nothing, as Discord's. */
  socials: { kind: SocialKind; url: string; name?: string }[];
  cvUrl: string | null;
  /** `challengeIds` is absent from older servers. */
  projects: { kind: "project"; id: number; name: string; challengeIds?: number[] }[];
  challenges: { id: number; name: string }[];
  helpTopics?: { id: number; name: string }[];
  /** Talks the person speaks at (visible schedule items). */
  activities?: {
    id: number;
    title: string;
    startsAt: string;
    endsAt: string;
    location: string | null;
    locationI18n?: I18nText | null;
  }[];
  /** Every company the person represents (a person can belong to several), oldest membership first. */
  enterprises?: {
    id: number;
    name: string;
    logoUrl: string | null;
    logoNegativeUrl?: string | null;
  }[];
}

export function apiAssetUrl(path: string): string {
  return `${withoutTrailingSlashes(API_URL)}${path}`;
}

/** A short, stable tag for a session, so cache keys never carry the cookie itself. */
function sessionTag(cookie: string): string {
  let hash = 5381;
  for (let index = 0; index < cookie.length; index += 1) {
    hash = ((hash << 5) + hash + cookie.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

export function clearPersistedPhotos(): void {
  const warn = (error: unknown) => console.warn("Could not clear the stored photos", error);
  void Image.clearDiskCache().catch(warn);
  void Image.clearMemoryCache().catch(warn);
}

/**
 * #934. The route is private, so the request carries the session cookie (expo-image sends it on
 * Android too, unlike React Native's `Image`), and the cache key includes the session so another
 * account re-checks access. Callers keep `cachePolicy="memory"` so a photo hidden later is gone
 * after the next launch; only the person's own photo (`persist`) reaches disk, cleared by
 * `clearPersistedPhotos`.
 */
export function apiImageSource(path: string): {
  uri: string;
  headers?: Record<string, string>;
  cacheKey?: string;
} {
  if (!path.startsWith("/")) return { uri: path };
  const url = apiAssetUrl(path);
  const cookie = getCurrentSessionCookie();
  return {
    uri: url,
    headers: { Cookie: cookie, ...editionHeaders() },
    cacheKey: `${sessionTag(cookie)}:${url}`,
  };
}

/** Lowercased and accent-free, so "José" matches "jose" (as the API search does). */
export function foldSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** #934: cards never carry an email address, so contact details cannot be searched. */
function diarySearchText(entry: DiaryEntry): string {
  const person = entry.person;
  const sponsor = entry.sponsor;
  return foldSearchText(
    [
      person?.displayName,
      person?.headline,
      person?.locationNote,
      ...(person?.projects ?? []).map((project) => project.name),
      ...(person?.challenges ?? []).map((challenge) => challenge.name),
      sponsor?.name,
      sponsor?.description,
      ...(sponsor?.challenges ?? []).map((challenge) => challenge.name),
      entry.note,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

export function filterDiaryEntries(
  entries: DiaryEntry[],
  { query, favouritesOnly }: { query: string; favouritesOnly: boolean },
): DiaryEntry[] {
  const needle = foldSearchText(query);
  return entries.filter(
    (entry) =>
      (!favouritesOnly || entry.starred) && (!needle || diarySearchText(entry).includes(needle)),
  );
}

export const SOCIAL_NAMES = {
  linkedin: "LinkedIn",
  github: "GitHub",
  discord: "Discord",
  x: "X",
  instagram: "Instagram",
} as const satisfies Partial<Record<SocialKind, string>>;

/** Brand names stay untranslated; a generic link shows its host. */
export function socialLabel(
  link: { kind: SocialKind; url: string },
  t: (key: MessageKey) => string,
): string {
  if (link.kind in SOCIAL_NAMES) return SOCIAL_NAMES[link.kind as keyof typeof SOCIAL_NAMES];
  if (link.kind === "website") return t("directoryWebsite");
  // The row shows the full link below, so the label is just the site.
  return displayUrl(link.url).split("/")[0] ?? link.url;
}

export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function cvFileName(displayName: string): string {
  const base = foldSearchText(displayName)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base ? `${base}-cv.pdf` : "cv.pdf";
}
