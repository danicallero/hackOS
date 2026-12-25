import { act, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Dimensions, StyleSheet, Text } from "react-native";
import { TwoPane, useTwoPane } from "@/components/two-pane";
import { renderMobile } from "./render";

let mockCrease: { x: number; width: number } | null = null;
jest.mock("@/theme/fold-region", () => ({ useBookCrease: () => mockCrease }));
jest.mock("@/components/pane-native-stack", () => ({
  NATIVE_PANE_STACK: true,
  PaneNativeStack: ({ enabled, children }: { enabled: boolean; children: unknown }) => {
    const { View } = require("react-native");
    return <View testID={`native-bar:${enabled}`}>{children}</View>;
  },
}));

const mounted = jest.fn();
function List() {
  useEffect(() => {
    mounted();
  }, []);
  return <Text>list</Text>;
}
function Host({ open = false, nativeBars }: { open?: boolean; nativeBars?: boolean }) {
  const layout = useTwoPane({ nativeBars });
  return (
    <TwoPane
      layout={layout}
      detail={open ? <Text>detail</Text> : null}
      placeholder={{ icon: "calendar", art: "schedule", title: "Choose one" }}
      placeholderBar={{ title: "" }}
    >
      <List />
    </TwoPane>
  );
}

function setWindow(width: number, height: number) {
  const metrics = { width, height, scale: 2, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}
const phone = Dimensions.get("window");
beforeEach(() => {
  mockCrease = null;
  mounted.mockClear();
});
afterEach(() => Dimensions.set({ window: phone, screen: phone }));

describe("a list beside what it opens (H18, H22, H47, H55, #1935)", () => {
  it("shows only the list where there is no room for both", async () => {
    setWindow(390, 844);
    await renderMobile(<Host open />);
    expect(screen.getByText("list")).toBeTruthy();
    expect(screen.queryByText("detail")).toBeNull();
    expect(screen.queryByText("Choose one")).toBeNull();
  });

  it("holds the detail's place until something is chosen", async () => {
    setWindow(1180, 820);
    const view = await renderMobile(<Host />);
    expect(screen.getByText("Choose one")).toBeTruthy();
    expect(screen.getByTestId("native-bar:true")).toBeTruthy();
    await view.rerender(<Host open />);
    expect(screen.getByText("detail")).toBeTruthy();
    expect(screen.queryByText("Choose one")).toBeNull();
  });

  it("keeps drawn bars where the screen has no native ones to give", async () => {
    setWindow(1180, 820);
    await renderMobile(<Host nativeBars={false} />);
    expect(screen.getByTestId("native-bar:false")).toBeTruthy();
  });

  it("never remounts the list when the window gains the second pane", async () => {
    setWindow(390, 844);
    await renderMobile(<Host />);
    await act(async () => setWindow(1180, 820));
    expect(screen.getByText("Choose one")).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it("ends the list at the crease of a phone held like a book", async () => {
    mockCrease = { x: 470, width: 12 };
    setWindow(951, 669);
    await renderMobile(<Host />);
    expect(StyleSheet.flatten(screen.getByTestId("list-pane").props.style).width).toBe(470);
    expect(StyleSheet.flatten(screen.getByTestId("detail-pane").props.style).marginLeft).toBe(12);
  });
});
