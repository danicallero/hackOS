import type { ActivityKind } from "@hackos/shared/activity-kinds";

/** H47: shared by grid, agenda and filter markers. */
export const SCHEDULE_CATEGORY_STYLES = {
  activity:
    "border-schedule-activity/40 border-l-schedule-activity bg-[color-mix(in_srgb,var(--schedule-activity)_10%,var(--background))] text-foreground",
  meal: "border-schedule-meal/40 border-l-schedule-meal bg-[color-mix(in_srgb,var(--schedule-meal)_10%,var(--background))] text-foreground",
  games:
    "border-schedule-games/40 border-l-schedule-games bg-[color-mix(in_srgb,var(--schedule-games)_10%,var(--background))] text-foreground",
  workshop:
    "border-schedule-workshop/40 border-l-schedule-workshop bg-[color-mix(in_srgb,var(--schedule-workshop)_10%,var(--background))] text-foreground",
  talk: "border-schedule-talk/40 border-l-schedule-talk bg-[color-mix(in_srgb,var(--schedule-talk)_10%,var(--background))] text-foreground",
  ceremony:
    "border-schedule-ceremony/40 border-l-schedule-ceremony bg-[color-mix(in_srgb,var(--schedule-ceremony)_10%,var(--background))] text-foreground",
  deadline:
    "border-schedule-deadline/40 border-l-schedule-deadline bg-[color-mix(in_srgb,var(--schedule-deadline)_10%,var(--background))] text-foreground",
  other:
    "border-muted-foreground/40 border-l-muted-foreground bg-[color-mix(in_srgb,var(--muted-foreground)_10%,var(--background))] text-foreground",
} satisfies Record<ActivityKind, string>;
