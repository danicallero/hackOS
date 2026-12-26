import { act, screen, within } from "@testing-library/react-native";
import { Dimensions, Text } from "react-native";
import { AuthScreen } from "@/components/auth-ui";
import { FixedLayout } from "@/components/fixed-layout";
import { renderMobile } from "./render";

const initial = Dimensions.get("window");

async function setFontScale(fontScale: number) {
  const metrics = { ...initial, fontScale };
  await act(async () => Dimensions.set({ window: metrics, screen: metrics }));
}

describe("a screen laid out to fit its window (H55, #1906)", () => {
  afterEach(() => setFontScale(1));

  it.each([1, 1.353])("stays fixed at the standard text size %s", async (fontScale) => {
    await setFontScale(fontScale);
    await renderMobile(
      <FixedLayout testID="layout">
        <Text>action</Text>
      </FixedLayout>,
    );
    expect(screen.getByTestId("layout").type).toBe("View");
  });

  it.each([1.786, 3.571])("scrolls at the accessibility text size %s", async (fontScale) => {
    await setFontScale(fontScale);
    await renderMobile(
      <FixedLayout testID="layout">
        <Text>action</Text>
      </FixedLayout>,
    );
    const layout = screen.getByTestId("layout");
    expect(layout.type).toBe("RCTScrollView");
    expect(within(layout).getByText("action")).toBeTruthy();
  });

  it("gives the fixed sign-in and session screens the same way out", async () => {
    await renderMobile(
      <AuthScreen scrollable={false}>
        <Text>action</Text>
      </AuthScreen>,
    );
    expect(JSON.stringify(screen.toJSON())).not.toContain("RCTScrollView");

    await setFontScale(3.571);
    expect(JSON.stringify(screen.toJSON())).toContain("RCTScrollView");
    expect(screen.getByText("action")).toBeTruthy();
  });
});
