// H43, H44: the API returns snake_case rows but takes camelCase bodies.

import type { Visibility } from "@/lib/challenges";

export interface Enterprise {
  id: number;
  name: string;
  website: string | null;
  logo_url: string | null;
  logo_negative_url: string | null;
  description: string | null;
  /** H44: `description` mirrors the first non-empty translation. */
  description_i18n: { en?: string; es?: string; gl?: string } | null;
  priority: number | null;
  kind: "sponsor" | "collaborator";
  position: number | null;
  visibility: Visibility;
  available_from: string | null;
  director_id: number | null;
  /** #935 */
  stand_scannable: boolean;
  /** H43: null is unlimited. */
  representative_limit: number | null;
  created_at: string;
}

const URL_SCHEME = /^https?:\/\//i;

export function websiteLabel(website: string | null): string {
  return website?.replace(URL_SCHEME, "") ?? "";
}

/** Mirrors LOGO_CONTENT_TYPES in the API's sponsors/schemas.ts. */
export const LOGO_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/gif",
] as const;

export const LOGO_ACCEPT = LOGO_CONTENT_TYPES.join(",");

export const GROUP_PREFIX = "group:";

interface EnterpriseGroup {
  priority: number | null;
  items: Enterprise[];
}

/** H45: unset priority sorts last. */
export function groupEnterprises(enterprises: Enterprise[]): EnterpriseGroup[] {
  const groups = new Map<number | null, EnterpriseGroup>();
  for (const e of enterprises) {
    const group = groups.get(e.priority) ?? { priority: e.priority, items: [] };
    group.items.push(e);
    groups.set(e.priority, group);
  }
  const rank = (n: number | null) => n ?? Number.POSITIVE_INFINITY;
  for (const group of groups.values()) {
    group.items.sort((a, b) => rank(a.position) - rank(b.position) || a.id - b.id);
  }
  return [...groups.values()].sort((a, b) => rank(a.priority) - rank(b.priority));
}

/**
 * Works on every enterprise, not only the filtered ones, because the API takes
 * the whole tier (H45).
 */
export function moveEnterprise(
  enterprises: Enterprise[],
  activeId: number,
  overId: string,
): { ids: number[]; priority: number } | null {
  const toGroup = overId.startsWith(GROUP_PREFIX);
  const over = enterprises.find((e) => String(e.id) === overId);
  const priority = toGroup ? Number(overId.slice(GROUP_PREFIX.length)) : over?.priority;
  if (!priority) return null;
  const tier =
    groupEnterprises(enterprises)
      .find((group) => group.priority === priority)
      ?.items.map((e) => e.id) ?? [];
  const index = over ? tier.indexOf(over.id) : tier.length;
  const ids = tier.filter((id) => id !== activeId);
  ids.splice(index, 0, activeId);
  return { ids, priority };
}
