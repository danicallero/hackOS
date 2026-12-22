"use client";

import {
  ACTIVITY_KINDS,
  type ActivityKind,
  DEFAULT_ACTIVITY_KIND,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import type { PublicScheduleItem } from "@/lib/logistics";

/** H59 follow-up. `item.type` is not audience-gated, so options come from the kinds present. */
function itemActivityKind(item: PublicScheduleItem): ActivityKind {
  return toActivityKind(item.type) ?? DEFAULT_ACTIVITY_KIND;
}

/** Distinct kinds across `items`, in ACTIVITY_KINDS display order. */
export function deriveScheduleKinds(items: readonly PublicScheduleItem[]): ActivityKind[] {
  const present = new Set<ActivityKind>();
  for (const item of items) present.add(itemActivityKind(item));
  return ACTIVITY_KINDS.filter((kind) => present.has(kind));
}

export function matchesScheduleKindFilter(
  item: PublicScheduleItem,
  selected: ReadonlySet<ActivityKind>,
): boolean {
  if (selected.size === 0) return true;
  return selected.has(itemActivityKind(item));
}
