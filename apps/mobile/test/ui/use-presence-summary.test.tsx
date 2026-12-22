import { renderHook, waitFor } from "@testing-library/react-native";

jest.mock("expo-router", () => ({ useFocusEffect: () => {} }));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(() => Promise.resolve({ signals: [], windows: [] })),
}));

import { apiFetch } from "@/lib/api";
import { usePresenceSummary } from "@/lib/use-presence-summary";

describe("usePresenceSummary (H8, H24)", () => {
  it("reads the timeline only for an operator allowed to", async () => {
    const hook = await renderHook(
      (enabled: boolean) => usePresenceSummary({ userId: 4, enabled }),
      { initialProps: false },
    );
    expect(apiFetch).not.toHaveBeenCalled();
    await hook.rerender(true);
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/presence/timeline/4"));
  });
});
