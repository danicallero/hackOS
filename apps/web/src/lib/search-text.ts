/** Fold search text only; labels, catalog names and stored values keep their spelling. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/** Whether `text` contains `query`, ignoring case, accents and spacing; an empty query matches everything. */
export function matchesSearch(text: string, query: string): boolean {
  const folded = normalizeSearchText(query);
  return !folded || normalizeSearchText(text).includes(folded);
}
