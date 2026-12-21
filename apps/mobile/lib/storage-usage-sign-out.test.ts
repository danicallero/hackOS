const mockStore = new Map<string, string>();
const mockWipe = jest.fn();
const mockDelete = jest.fn();

jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockStore.set(key, value),
  deleteItemAsync: async (key: string) => void mockStore.delete(key),
}));
jest.mock("expo-file-system", () => {
  class File {
    name: string;
    extension: string;
    constructor(mockName: string) {
      this.name = mockName;
      this.extension = mockName.slice(mockName.lastIndexOf("."));
    }
    delete() {
      mockDelete(this.name);
    }
  }
  const directory = (mockName: string) => ({ name: mockName, delete: () => mockDelete(mockName) });
  return {
    File,
    Paths: {
      cache: {
        list: () => [
          new File("ticket.pkpass"),
          new File("tint-1"),
          directory("viewer"),
          directory("pdf-pages-7"),
          directory("image-cache"),
        ],
      },
    },
  };
});
jest.mock("./offline-cache", () => ({ clearOfflineCache: jest.fn() }));
jest.mock("./scanner-db", () => ({ wipeAttendanceRoster: () => mockWipe() }));

import { notifySignOut } from "./sign-out-events";
import { retryPendingRosterWipe } from "./storage-usage";

beforeEach(() => {
  mockStore.clear();
  mockWipe.mockReset().mockResolvedValue(undefined);
  mockDelete.mockClear();
});

describe("local data at sign-out (H53, H16)", () => {
  it("removes private downloads and the roster", async () => {
    await notifySignOut();

    expect(mockDelete.mock.calls.flat()).toEqual(["ticket.pkpass", "viewer", "pdf-pages-7"]);
    expect(mockWipe).toHaveBeenCalledTimes(1);
    await retryPendingRosterWipe();
    expect(mockWipe).toHaveBeenCalledTimes(1);
  });

  it("finishes a failed roster wipe on the next launch", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockWipe.mockRejectedValueOnce(new Error("database is locked"));
    await notifySignOut();
    expect(warn).toHaveBeenCalled();

    await retryPendingRosterWipe();
    await retryPendingRosterWipe();

    expect(mockWipe).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
