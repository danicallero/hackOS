import type { PublicScheduleItem } from "@/lib/logistics";

/** H48 */
export function deriveScheduleCompanies(
  items: readonly PublicScheduleItem[],
): { id: number; name: string }[] {
  const byId = new Map<number, string>();
  for (const item of items) for (const e of item.enterprises ?? []) byId.set(e.id, e.name);
  return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function matchesScheduleCompanyFilter(
  item: PublicScheduleItem,
  selected: ReadonlySet<string>,
): boolean {
  if (selected.size === 0) return true;
  return (item.enterprises ?? []).some((e) => selected.has(String(e.id)));
}

export function scheduleLinksText(item: PublicScheduleItem): string {
  return [
    ...(item.speakers ?? []).map((s) => s.name),
    ...(item.guestSpeakers ?? []),
    ...(item.enterprises ?? []).map((e) => e.name),
  ].join(" ");
}
