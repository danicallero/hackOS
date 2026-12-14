// Enterprise (sponsor) management — shared types & helpers (H43/H44).
// The API returns enterprise rows in snake_case (apps/api/.../sponsors/service.ts
// COLUMNS) while create/update bodies are camelCase — kept apart deliberately.

import type { Visibility } from "@/lib/challenges";

/** Row shape returned by GET /api/enterprises and /api/enterprises/:id. */
export interface Enterprise {
  id: number;
  name: string;
  website: string | null;
  logo_url: string | null;
  logo_negative_url: string | null;
  description: string | null;
  /** H44: per-language description; `description` mirrors its first non-empty translation. */
  description_i18n: { en?: string; es?: string; gl?: string } | null;
  priority: number | null;
  kind: "sponsor" | "collaborator";
  position: number | null;
  visibility: Visibility;
  available_from: string | null;
  director_id: number | null;
  /** #935: attendees can collect this stand by scanning it (staff-controlled). */
  stand_scannable: boolean;
  created_at: string;
}

const URL_SCHEME = /^https?:\/\//i;

export function websiteLabel(website: string | null): string {
  return website?.replace(URL_SCHEME, "") ?? "";
}

/** The URL for a website typed without its scheme: null clears it, undefined is not a URL. */
export function websiteFromLabel(
  label: string,
  previous: string | null,
): string | null | undefined {
  const text = label.trim();
  if (!text) return null;
  const url = URL_SCHEME.test(text)
    ? text
    : `${previous?.match(URL_SCHEME)?.[0] ?? "https://"}${text}`;
  return !/\s/.test(url) && URL.canParse(url) ? url : undefined;
}

/** Null clears the priority, undefined is not a positive whole number. */
export function priorityFromText(value: string): number | null | undefined {
  const text = value.trim();
  if (!text) return null;
  return /^[1-9]\d*$/.test(text) ? Number(text) : undefined;
}

/** Mirror of sponsors/schemas.ts LOGO_CONTENT_TYPES — accepted logo MIME types. */
export const LOGO_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/gif",
] as const;

export const LOGO_ACCEPT = LOGO_CONTENT_TYPES.join(",");

type EnterpriseTab = "summary" | "profile" | "members" | "stand";

/** Removed tabs keep old deep links working (#928, #929). */
export const ENTERPRISE_TAB_ALIASES: Partial<Record<string, EnterpriseTab>> = {
  overview: "profile",
  invitations: "profile",
  challenges: "summary",
  judges: "members",
};

/**
 * The summary and members list only what a manager or the enterprise's own rep
 * can load (H43, H46, H73). Company tags are staff-only (#935).
 */
export function enterpriseTabs({
  canManage,
  isSponsorRep,
}: {
  canManage: boolean;
  isSponsorRep: boolean;
}): EnterpriseTab[] {
  const affiliated = canManage || isSponsorRep;
  return [
    ...(affiliated ? (["summary"] as const) : []),
    "profile",
    ...(affiliated ? (["members"] as const) : []),
    ...(canManage ? (["stand"] as const) : []),
  ];
}

export const GROUP_PREFIX = "group:";

interface EnterpriseGroup {
  priority: number | null;
  items: Enterprise[];
}

/** H45: one group per priority, lowest first (unset last); manual order, then creation order, inside. */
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
 * Final order of the destination tier after dropping `activeId` on `overId`
 * (an enterprise, or `GROUP_PREFIX` + priority). Null when nothing moves.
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
