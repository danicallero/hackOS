const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .trim();

function rank(name: string, needle: string): number {
  if (name === needle) return 0;
  if (name.startsWith(needle)) return 1;
  if (name.split(/\s+/).some((word) => word.startsWith(needle))) return 2;
  return name.includes(needle) ? 3 : 4;
}

/** H48/H61: closest names first, so the likeliest answer is the one above the keyboard. */
export function byRelevance<T>(items: readonly T[], query: string, name: (item: T) => string): T[] {
  const needle = fold(query);
  if (!needle) return [...items];
  return [...items].sort((a, b) => rank(fold(name(a)), needle) - rank(fold(name(b)), needle));
}
