import { act, renderHook, waitFor } from "@testing-library/react-native";

const mockPendingScans = jest.fn();

jest.mock("./api", () => ({ ApiError: class extends Error {}, apiFetch: jest.fn() }));
jest.mock("./me-context", () => ({ useMeContext: () => ({ me: { id: 7 } }) }));
jest.mock("./scanner-db", () => ({
  getScannerMeta: async () => ({ lastSync: null }),
  pendingScans: () => mockPendingScans(),
  syncErrorHistory: async () => [],
}));
jest.mock("./scanner-sync", () => ({
  synchronizeScanner: () => new Promise(() => {}),
  getClockSkewMs: () => null,
}));

import { useScannerSync } from "./use-scanner";

it("reports a broken local queue instead of rejecting a refresh (H25)", async () => {
  mockPendingScans.mockRejectedValue(new Error("database is locked"));
  const { result, unmount } = await renderHook(() => useScannerSync());

  await act(() => expect(result.current.refreshLocal()).resolves.toBeUndefined());
  await waitFor(() => expect(result.current.localError?.message).toBe("database is locked"));
  unmount();
});
