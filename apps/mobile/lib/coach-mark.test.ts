import {
  hasOpenQueueEntry,
  hasSeenCoachMark,
  markCoachMarkSeen,
  resetCoachMarks,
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
  it("counts only the entries still in a queue", () => {
    expect(hasOpenQueueEntry([{ status: "waiting" }])).toBe(true);
    expect(hasOpenQueueEntry([])).toBe(false);
    expect(hasOpenQueueEntry([{ status: "completed" }, { status: "cancelled" }])).toBe(false);
  });

  it("remembers what was seen until signing out resets it", async () => {
    expect(await hasSeenCoachMark("projects-queue")).toBe(false);
    await markCoachMarkSeen("projects-queue");
    expect(await hasSeenCoachMark("projects-queue")).toBe(true);
    await resetCoachMarks();
    expect(await hasSeenCoachMark("projects-queue")).toBe(false);
  });
});
