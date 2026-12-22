"use client";

import { roleAudienceId } from "@hackos/shared/schedule-form";
import type { Translate } from "@/lib/i18n";
import type { PublicScheduleItem, ScheduleAudience } from "@/lib/logistics";

/**
 * H59 follow-up. The API only sends items the caller may see and strips role tags they do not hold,
 * so options come from the items. A role the viewer cannot name (no role list without schedule
 * access) is not offered.
 */
export type ViewerScheduleSegment = "everyone" | ScheduleAudience;

function itemScheduleSegments(item: PublicScheduleItem): ViewerScheduleSegment[] {
  return item.audiences && item.audiences.length > 0 ? item.audiences : ["everyone"];
}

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
