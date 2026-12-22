/** #935 */
export interface SponsorCard {
  enterpriseId: number;
  name: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  description: string | null;
  /** H44 */
  descriptionTranslations?: Record<string, string>;
  website: string | null;
  challenges: { id: number; name: string }[];
}

/** #935: `starred` only marks a saved entry and never adds or removes it. */
export interface DiaryMark {
  id: number;
  starred: boolean;
  note: string | null;
}

export interface CollectionItem extends SponsorCard {
  entry: (DiaryMark & { createdAt: string }) | null;
}

export interface SponsorCollection {
  total: number;
  collected: number;
  items: CollectionItem[];
}
