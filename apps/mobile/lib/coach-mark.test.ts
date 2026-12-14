import {
  hasOpenQueueEntry,
  hasSeenCoachMark,
  markCoachMarkSeen,
  resetCoachMarks,
  shouldShowCoachMark,
} from "./coach-mark";

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

describe("one-time coach mark (H29)", () => {
  it("shows with a queue entry and nothing seen yet", () => {
    expect(
      shouldShowCoachMark({ hasTarget: hasOpenQueueEntry([{ status: "waiting" }]), seen: false }),
    ).toBe(true);
  });

  it("does not show without a queue entry, or while the flag is still loading", () => {
    expect(hasOpenQueueEntry([])).toBe(false);
    expect(hasOpenQueueEntry([{ status: "completed" }, { status: "cancelled" }])).toBe(false);
    expect(shouldShowCoachMark({ hasTarget: false, seen: false })).toBe(false);
    expect(shouldShowCoachMark({ hasTarget: true, seen: null })).toBe(false);
  });

  it("never shows again once seen, even when entries come and go", async () => {
    expect(await hasSeenCoachMark("projects-queue")).toBe(false);
    await markCoachMarkSeen("projects-queue");
    expect(await hasSeenCoachMark("projects-queue")).toBe(true);
    expect(shouldShowCoachMark({ hasTarget: true, seen: true })).toBe(false);
  });

  it("shows once more after signing out resets it", async () => {
    await markCoachMarkSeen("projects-queue");
    await resetCoachMarks();
    const seen = await hasSeenCoachMark("projects-queue");
    expect(
      shouldShowCoachMark({ hasTarget: hasOpenQueueEntry([{ status: "waiting" }]), seen }),
    ).toBe(true);
  });
});
