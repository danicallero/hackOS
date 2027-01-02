export function normalizeCatalogName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/**
 * H12, H61: the name a person proposes is shown beside the curated ones, so it starts with a capital.
 * A first word that already has one ("iOS", "iPhone") is a brand and stays as typed.
 */
export function proposedCatalogName(name: string): string {
  return normalizeCatalogName(name).replace(/^\p{Ll}(?=[^\s\p{Lu}]*(?:\s|$))/u, (first) =>
    first.toLocaleUpperCase("en"),
  );
}
