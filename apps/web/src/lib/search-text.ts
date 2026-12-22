/** For matching only: displayed and stored values keep their spelling. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export function matchesSearch(text: string, query: string): boolean {
  const folded = normalizeSearchText(query);
  return !folded || normalizeSearchText(text).includes(folded);
}
