import { act, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, View } from "react-native";
import { RevealOverlay, useReveal } from "@/components/reveal-overlay";
import { renderMobile } from "./render";

let controller: ReturnType<typeof useReveal>;
function Ticket({ dark }: { dark: boolean }) {
  controller = useReveal("Ticket");
  return (
    <RevealOverlay reveal={controller} testID="wallet" closeLabel="Close" dark={dark}>
      {() => <View testID="pass" />}
    </RevealOverlay>
  );
}

const phone = Dimensions.get("window");
afterEach(() => Dimensions.set({ window: phone, screen: phone }));

async function open(width: number, height: number, insets = { left: 0, right: 0 }, dark = true) {
  const metrics = { ...phone, width, height };
  Dimensions.set({ window: metrics, screen: metrics });
  await renderMobile(<Ticket dark={dark} />, { insets });
  await act(async () => controller.show());
}

/** The flight scales one window-sized sheet, so its children are measured on it. */
function sheetStyle() {
  return StyleSheet.flatten(screen.getByTestId("wallet-stage").parent?.props.style);
}

describe("ticket stage (H28, H55, #1894)", () => {
  it.each([
    ["iPad", 1376, 1032, { left: 0, right: 0 }],
    ["Duo with a side column", 951, 669, { left: 0, right: 84 }],
  ])("fills the display behind the pass's column: %s", async (_device, width, height, insets) => {
    await open(width, height, insets);
    expect(sheetStyle()).toMatchObject({ height, width });
    expect(StyleSheet.flatten(screen.getByTestId("wallet-stage").props.style)).toMatchObject({
      bottom: 0,
      left: 0,
      position: "absolute",
      right: 0,
      top: 0,
    });
  });

  it("keeps the pass in the reading column", async () => {
    await open(1376, 1032);
    let node = screen.getByTestId("pass").parent;
    while (node && StyleSheet.flatten(node.props.style)?.maxWidth === undefined) node = node.parent;
    expect(StyleSheet.flatten(node?.props.style).maxWidth).toBe(960);
  });

  it("paints no stage behind a light page", async () => {
    await open(1376, 1032, undefined, false);
    expect(screen.queryByTestId("wallet-stage")).toBeNull();
  });
});
