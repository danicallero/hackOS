import type { NotificationPreferences } from "./notification-preferences";
import {
  isEntrySubscribedFrom,
  itemCategory,
  kindCategory,
  preferenceFor,
} from "./schedule-subscriptions";

const prefs = (overrides: NotificationPreferences["overrides"] = []): NotificationPreferences => ({
  channels: ["in_app", "push"],
  mandatoryCategories: [],
  overrides,
});

describe("schedule subscription rules (H59)", () => {
  it("names the per-entry and per-kind categories", () => {
    expect(itemCategory(21)).toBe("schedule:21");
    expect(kindCategory("workshop")).toBe("schedule:type:workshop");
  });

  it("reads only the push channel of a category", () => {
    const inApp = { category: "schedule:21", channel: "in_app" as const, enabled: true };
    const push = { category: "schedule:21", channel: "push" as const, enabled: false };
    expect(preferenceFor(prefs([inApp, push]), "schedule:21")).toBe(push);
    expect(preferenceFor(prefs([inApp]), "schedule:21")).toBeUndefined();
  });

  it("is not subscribed without any override", () => {
    expect(isEntrySubscribedFrom(prefs(), { id: 21, type: "workshop" })).toBe(false);
    expect(isEntrySubscribedFrom(prefs(), { id: 21, type: null })).toBe(false);
  });

  it("inherits the kind subscription for entries without their own choice", () => {
    const kind = prefs([{ category: "schedule:type:workshop", channel: "push", enabled: true }]);
    expect(isEntrySubscribedFrom(kind, { id: 21, type: "workshop" })).toBe(true);
    expect(isEntrySubscribedFrom(kind, { id: 21, type: "talk" })).toBe(false);
    expect(isEntrySubscribedFrom(kind, { id: 21, type: null })).toBe(false);
  });

  it("lets an entry's own choice override its kind in both directions", () => {
    const optOut = prefs([
      { category: "schedule:type:workshop", channel: "push", enabled: true },
      { category: "schedule:21", channel: "push", enabled: false },
    ]);
    expect(isEntrySubscribedFrom(optOut, { id: 21, type: "workshop" })).toBe(false);
    expect(isEntrySubscribedFrom(optOut, { id: 22, type: "workshop" })).toBe(true);
    const optIn = prefs([{ category: "schedule:21", channel: "push", enabled: true }]);
    expect(isEntrySubscribedFrom(optIn, { id: 21, type: "workshop" })).toBe(true);
  });
});
