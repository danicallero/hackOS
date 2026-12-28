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

export interface CollectionStep {
  before: number;
  collected: number;
  total: number;
}

/** The count a scanned stand moves, or null for a company the loaded album does not list. */
export function collectionStep(
  collection: SponsorCollection | null,
  enterpriseId: number,
): CollectionStep | null {
  const item = collection?.items.find((one) => one.enterpriseId === enterpriseId);
  if (!collection || !item) return null;
  const { collected, total } = collection;
  return { before: collected, collected: item.entry ? collected : collected + 1, total };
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
