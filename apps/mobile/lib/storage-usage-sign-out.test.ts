const mockStore = new Map<string, string>();
const mockWipe = jest.fn();
const mockDelete = jest.fn();
const mockClearCache = jest.fn();
const mockWipeOwner = jest.fn();
const mockWipeAll = jest.fn();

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
jest.mock("./offline-cache", () => ({ clearOfflineCache: () => mockClearCache() }));
jest.mock("./scanner-db", () => ({
  wipeAttendanceRoster: () => mockWipe(),
  wipeOfflineScanQueue: (owner: number) => mockWipeOwner(owner),
  wipeAllOfflineScanQueues: () => mockWipeAll(),
}));

import { notifySignOut } from "./sign-out-events";
import {
  clearAccountData,
  clearAllCaches,
  clearApiEnvironmentData,
  retryPendingRosterWipe,
} from "./storage-usage";

beforeEach(() => {
  mockStore.clear();
  mockWipe.mockReset().mockResolvedValue(undefined);
  mockDelete.mockReset();
  for (const mock of [mockClearCache, mockWipeOwner, mockWipeAll])
    mock.mockReset().mockResolvedValue(undefined);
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

const PRIVATE_FILES = ["ticket.pkpass", "viewer", "pdf-pages-7"];

it("deletes the other private files when one cannot be deleted (H16)", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockDelete.mockImplementationOnce(() => {
    throw new Error("file in use");
  });
  await notifySignOut();
  expect(mockDelete.mock.calls.flat()).toEqual(PRIVATE_FILES);
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
});

describe("removing what the device keeps (H54)", () => {
  it("closing the account removes its cache, files, roster and own scan queue", async () => {
    await clearAccountData(7);

    expect(mockClearCache).toHaveBeenCalledTimes(1);
    expect(mockWipe).toHaveBeenCalledTimes(1);
    expect(mockWipeOwner.mock.calls).toEqual([[7]]);
    expect(mockWipeAll).not.toHaveBeenCalled();
    expect(mockDelete.mock.calls.flat()).toEqual(PRIVATE_FILES);
  });

  it("changing the server removes everyone's scan queue", async () => {
    await clearApiEnvironmentData();

    expect(mockClearCache).toHaveBeenCalledTimes(1);
    expect(mockWipe).toHaveBeenCalledTimes(1);
    expect(mockWipeAll).toHaveBeenCalledTimes(1);
    expect(mockDelete.mock.calls.flat()).toEqual(PRIVATE_FILES);
  });

  it.each([
    ["account", () => clearAccountData(7), mockWipeOwner],
    ["server", () => clearApiEnvironmentData(), mockWipeAll],
  ])("reports a failed %s removal after removing the rest", async (_name, clear, wipe) => {
    wipe.mockRejectedValueOnce(new Error("database is locked"));
    await expect(clear()).rejects.toThrow("database is locked");
    expect(mockClearCache).toHaveBeenCalledTimes(1);
    expect(mockDelete.mock.calls.flat()).toEqual(PRIVATE_FILES);
  });

  it("the Clear cache button keeps scans not sent yet, and the roster of whoever has none", async () => {
    await clearAllCaches(false);
    expect(mockWipe).not.toHaveBeenCalled();
    await clearAllCaches(true);
    expect(mockWipe).toHaveBeenCalledTimes(1);
    expect(mockWipeOwner).not.toHaveBeenCalled();
    expect(mockWipeAll).not.toHaveBeenCalled();
  });
});
