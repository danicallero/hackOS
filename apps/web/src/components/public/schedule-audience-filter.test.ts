import { describe, expect, it } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import {
  deriveViewerScheduleSegments,
  matchesScheduleSegmentFilter,
} from "./schedule-audience-filter";

// H59: the viewer's audience filter derives its options from what the API
// already sent this caller: items without audience are for "everyone", the
// rest name the roles the caller holds.

const roleNames = new Map([
  [14, "Mentor"],
  [15, "Participant"],
]);

function item(overrides: Partial<PublicScheduleItem> = {}): PublicScheduleItem {
  return {
    id: 1,
    title: "Opening ceremony",
    description: null,
    location: null,
    type: null,
    startsAt: "2026-07-22T13:00:00.000Z",
    endsAt: "2026-07-22T14:00:00.000Z",
    publishAt: null,
    audiences: [],
    primaryLanguage: "es",
    titleI18n: {},
    descriptionI18n: {},
    ...overrides,
  };
}

describe("deriveViewerScheduleSegments", () => {
  it("offers everyone for items without audience", () => {
    expect(deriveViewerScheduleSegments([item()], roleNames)).toEqual(["everyone"]);
  });

  it("adds each named role, sorted by name", () => {
    const items = [
      item({ id: 1 }),
      item({ id: 2, audiences: ["role:15"] }),
      item({ id: 3, audiences: ["role:14"] }),
    ];
    expect(deriveViewerScheduleSegments(items, roleNames)).toEqual([
      "everyone",
      "role:14",
      "role:15",
    ]);
  });

  it("skips a role the viewer cannot name", () => {
    expect(deriveViewerScheduleSegments([item({ audiences: ["role:99"] })], roleNames)).toEqual([]);
  });

  it("is empty without items", () => {
    expect(deriveViewerScheduleSegments([], roleNames)).toEqual([]);
  });
});

describe("matchesScheduleSegmentFilter", () => {
  it("matches everything when nothing is selected", () => {
    expect(matchesScheduleSegmentFilter(item({ audiences: ["role:14"] }), new Set())).toBe(true);
  });

  it("an item without audience matches only the everyone segment", () => {
    expect(matchesScheduleSegmentFilter(item(), new Set(["everyone"]))).toBe(true);
    expect(matchesScheduleSegmentFilter(item(), new Set(["role:15"]))).toBe(false);
  });

  it("an item with roles matches any of its roles", () => {
    const tagged = item({ audiences: ["role:14", "role:15"] });
    expect(matchesScheduleSegmentFilter(tagged, new Set(["role:14"]))).toBe(true);
    expect(matchesScheduleSegmentFilter(tagged, new Set(["everyone"]))).toBe(false);
  });
});
