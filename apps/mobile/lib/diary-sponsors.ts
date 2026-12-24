import { foldSearchText } from "@/lib/directory";

/** One collected stand, as `GET /api/me/diary/sponsors` returns it (#935). */
export interface SponsorCollectionEntry {
  id: number;
  starred: boolean;
  note: string | null;
  createdAt: string;
}

/** One collectible company: revealed, with an active stand tag or already collected. */
export interface SponsorCollectionItem {
  enterpriseId: number;
  name: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  description: string | null;
  /** H44: per-language description (companyDescription picks the viewer's). */
  descriptionTranslations?: Record<string, string>;
  website: string | null;
  challenges: { id: number; name: string }[];
  /** null until this attendee scans the company's stand. */
  entry: SponsorCollectionEntry | null;
}

export interface SponsorCollection {
  total: number;
  collected: number;
  /** Sponsor priority (1 first, unset last), then name; collected or not. */
  items: SponsorCollectionItem[];
}

export function filterCompanies(
  items: SponsorCollectionItem[],
  { query, favouritesOnly }: { query: string; favouritesOnly: boolean },
): SponsorCollectionItem[] {
  const needle = foldSearchText(query);
  return items.filter(
    (item) =>
      (!favouritesOnly || item.entry?.starred) &&
      (!needle || foldSearchText(`${item.name} ${item.entry?.note ?? ""}`).includes(needle)),
  );
}

export function collectionProgress(collection: Pick<SponsorCollection, "total" | "collected">) {
  if (collection.total <= 0) return 0;
  return Math.min(1, Math.max(0, collection.collected / collection.total));
}

export function companyMonogram(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1
      ? [words[0], words[1]].map((word) => Array.from(word)[0])
      : Array.from(name).slice(0, 2);
  return letters.join("").toUpperCase();
}
