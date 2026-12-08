import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { SideInsetsAppliedContext, useSideInsets } from "@/lib/vertical-bar-edge";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 72 }),
}));
jest.mock("@/modules/fold-region", () => ({ __esModule: true, default: null }));

// H4: a sheet zeroes the insets for its own content only; the tab bar and the panes outside it
// keep the column, so a sheet can never make the bar lose its side.
describe("useSideInsets scope", () => {
  it("keeps the side column outside a sheet", async () => {
    const { result } = await renderHook(() => useSideInsets());
    expect(result.current.right).toBe(72);
  });

  it("is zero only under the sheet's marker", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SideInsetsAppliedContext.Provider value>{children}</SideInsetsAppliedContext.Provider>
    );
    const { result } = await renderHook(() => useSideInsets(), { wrapper });
    expect(result.current).toEqual({ left: 0, right: 0 });
  });
});
