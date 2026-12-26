import { renderHook } from "@testing-library/react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { SideRegionProvider, sideRegionForInsets } from "@/lib/side-region";
import { useNativeBarClearance } from "@/lib/use-native-bar-clearance";
import { space } from "@/theme";

async function clearance(insets: { left: number; right: number }, below: number, bar: number) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SideRegionProvider value={sideRegionForInsets(insets)}>
      <HeaderHeightContext.Provider value={bar}>{children}</HeaderHeightContext.Provider>
    </SideRegionProvider>
  );
  const { result } = await renderHook(() => useNativeBarClearance(below), { wrapper });
  return result.current;
}

beforeEach(() => jest.replaceProperty(Platform, "OS", "ios"));
afterEach(() => jest.restoreAllMocks());

it("starts under the bar of a folded Duo, whose top inset is zero (H22, H55, #1921)", async () => {
  expect(await clearance({ left: 0, right: 84 }, 56, 82)).toBe(82 + space.sm);
});

it("leaves every other phone and the iPad where they were (H22, H55, #1921)", async () => {
  expect(await clearance({ left: 0, right: 0 }, 115, 125)).toBe(115);
});
