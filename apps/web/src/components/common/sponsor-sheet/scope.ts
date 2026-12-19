/**
 * `"all"` is the organisation's page; otherwise the companies the person
 * represents, whose rows are editable (H71). A person can represent several (H44).
 */
export type SheetScope = "all" | { companies: { id: number; name: string }[] };

export function inScope(scope: SheetScope, enterpriseId: number): boolean {
  return scope === "all" || scope.companies.some((company) => company.id === enterpriseId);
}

/** The scoped companies lead the sheet. */
export function scopeFirst<T extends { id: number }>(scope: SheetScope, companies: T[]): T[] {
  return scope === "all"
    ? companies
    : [...companies].sort((a, b) => Number(inScope(scope, b.id)) - Number(inScope(scope, a.id)));
}
