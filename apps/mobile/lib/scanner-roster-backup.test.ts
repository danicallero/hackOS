const mockStorage = new Map<string, string>();
let mockKey = "key-1";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockStorage.set(key, value),
    removeItem: async (key: string) => void mockStorage.delete(key),
  },
}));
jest.mock("./scanner-crypto", () => ({
  getRosterKey: async () => mockKey,
  encryptJson: async (value: unknown, key: string) => btoa(JSON.stringify([key, value])),
  decryptJson: async (sealed: string, key: string) => {
    const [sealedWith, value] = JSON.parse(atob(sealed));
    if (sealedWith !== key) throw new Error("wrong key");
    return value;
  },
}));

import { clearRosterBackup, loadRosterBackup, saveRosterBackup } from "./scanner-roster-backup";
import type { ScannerSnapshot } from "./scanner-types";

const roster: ScannerSnapshot = {
  generatedAt: "2026-01-01T00:00:00.000Z",
  revokedTicketTokens: ["ticket-gone"],
  people: [],
  activities: [],
  activityStates: [],
};

beforeEach(() => {
  mockStorage.clear();
  mockKey = "key-1";
});

describe("stored roster (H22, H25)", () => {
  it("reads back what was saved, never in clear, until it is cleared", async () => {
    expect(await loadRosterBackup()).toBeNull();
    await saveRosterBackup(roster);
    expect([...mockStorage.values()].join()).not.toContain("ticket-gone");
    expect(await loadRosterBackup()).toEqual(roster);

    await clearRosterBackup();
    expect(await loadRosterBackup()).toBeNull();
  });

  it("is nothing once its key was replaced at sign-out", async () => {
    await saveRosterBackup(roster);
    mockKey = "key-2";
    expect(await loadRosterBackup()).toBeNull();
  });
});
