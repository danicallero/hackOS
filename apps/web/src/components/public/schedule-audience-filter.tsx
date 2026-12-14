"use client";

import { roleAudienceId } from "@hackos/shared/schedule-form";
import type { Translate } from "@/lib/i18n";
import type { PublicScheduleItem, ScheduleAudience } from "@/lib/logistics";

/**
 * The general schedule viewer's own audience filter (H59 follow-up), distinct
 * from the Manage Schedule table's `ScheduleFilterMenu` (schedule/
 * schedule-dialogs.tsx), which filters an *editor's* view while managing
 * every item including drafts. This one narrows what a viewer already
 * received from /api/public/activities — the API only ever sends items a
 * caller is entitled to see and strips role tags the caller doesn't hold, so
 * the segments worth offering are what is present across the items: "everyone"
 * for items without audience, plus each named role. A role the viewer cannot
 * name (no role list without schedule access) is not offered.
 */
export type ViewerScheduleSegment = "everyone" | ScheduleAudience;

function itemScheduleSegments(item: PublicScheduleItem): ViewerScheduleSegment[] {
  return item.audiences && item.audiences.length > 0 ? item.audiences : ["everyone"];
}

/** Distinct segments across `items` with a displayable name, in a stable display order. */
export function deriveViewerScheduleSegments(
  items: readonly PublicScheduleItem[],
  roleNames: ReadonlyMap<number, string>,
): ViewerScheduleSegment[] {
  const present = new Set<ViewerScheduleSegment>();
  for (const item of items) {
    for (const segment of itemScheduleSegments(item)) {
      const roleId = roleAudienceId(segment);
      if (segment === "everyone" || (roleId !== null && roleNames.has(roleId)))
        present.add(segment);
    }
  }
  const roles = [...present].filter(
    (segment): segment is ScheduleAudience => segment !== "everyone",
  );
  const ordered = roles.sort((a, b) =>
    (roleNames.get(roleAudienceId(a) ?? 0) ?? "").localeCompare(
      roleNames.get(roleAudienceId(b) ?? 0) ?? "",
    ),
  );
  return present.has("everyone") ? ["everyone", ...ordered] : ordered;
}

export function matchesScheduleSegmentFilter(
  item: PublicScheduleItem,
  selected: ReadonlySet<ViewerScheduleSegment>,
): boolean {
  if (selected.size === 0) return true;
  return itemScheduleSegments(item).some((segment) => selected.has(segment));
}

export function segmentLabel(
  segment: ViewerScheduleSegment,
  t: Translate,
  roleNames: ReadonlyMap<number, string>,
): string {
  if (segment === "everyone") return t("audienceEveryone");
  return roleNames.get(roleAudienceId(segment) ?? 0) ?? t("rolesTitle");
}
