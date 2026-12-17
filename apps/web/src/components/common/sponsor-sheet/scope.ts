/** `"all"` is the organisation's page; a company shows its own rows as editable (H71). */
export type SheetScope = "all" | { enterpriseId: number };

export function inScope(scope: SheetScope, enterpriseId: number): boolean {
  return scope === "all" || scope.enterpriseId === enterpriseId;
}

/** The scoped company leads the sheet. */
export function scopeFirst<T extends { id: number }>(scope: SheetScope, companies: T[]): T[] {
  return scope === "all"
    ? companies
    : [...companies].sort(
        (a, b) => Number(b.id === scope.enterpriseId) - Number(a.id === scope.enterpriseId),
      );
}
