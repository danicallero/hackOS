export const PAGE_SIZE = 200;

/**
 * Screens that filter or search a whole list in the browser read it through
 * bounded pages instead of one unbounded response.
 */
export async function loadAllPages<T>(
  fetchPage: (page: { limit: number; offset: number }) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const items: T[] = [];
  let total: number;
  do {
    const page = await fetchPage({ limit: PAGE_SIZE, offset: items.length });
    total = page.total;
    items.push(...page.items);
    if (page.items.length === 0) break;
  } while (items.length < total);
  return items;
}
