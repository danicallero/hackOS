import { act, screen } from "@testing-library/react-native";
import { Dimensions, Platform, StyleSheet, View } from "react-native";
import { RevealOverlay, useReveal } from "@/components/reveal-overlay";
import { OfflineNotice } from "@/components/status-notice";
import { colors } from "@/theme";
import { readingColumn } from "@/theme/layout-participant";
import { renderMobile } from "./render";

let controller: ReturnType<typeof useReveal>;
function Ticket({ dark }: { dark: boolean }) {
  controller = useReveal("Ticket");
  return (
    <RevealOverlay reveal={controller} testID="wallet" closeLabel="Close" dark={dark}>
      {() => (
        <>
          <View testID="pass" />
          <OfflineNotice updatedAt="2026-10-10T10:00:00.000Z" />
        </>
      )}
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

it("shows its notice over a page that has one, and leaves the page's alone (H28)", async () => {
  await renderMobile(
    <>
      <OfflineNotice updatedAt="2026-10-10T09:00:00.000Z" />
      <Ticket dark />
    </>,
  );
  await act(async () => controller.show());
  expect(screen.getAllByText(/Offline/i, { includeHiddenElements: true })).toHaveLength(2);
});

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

  it.each([
    ["the stage's ink on the stage", true, "onBackdropSecondary"],
    ["the page's ink on a light page", false, "secondaryLabel"],
  ] as const)("writes a notice in %s", async (_ink, dark, token) => {
    await open(390, 844, undefined, dark);
    const notice = screen.getByText(/Offline/i);
    expect(StyleSheet.flatten(notice.props.style).color).toEqual(colors[token]);
  });
});

function Queue() {
  controller = useReveal("Queue");
  return (
    <RevealOverlay
      reveal={controller}
      testID="queue"
      closeLabel="Close"
      title="My queue"
      trailingClose
      accessory={<View />}
    >
      {() => null}
    </RevealOverlay>
  );
}

it.each([
  ["iPad mini on its side", 1133, 744],
  ["iPad mini upright", 744, 1133],
  ["iPhone", 390, 844],
])("starts its title and ends its buttons on the lines of the rows: %s (H38, H55)", async (_device, width, height) => {
  const metrics = { ...phone, width, height };
  Dimensions.set({ window: metrics, screen: metrics });
  const pad = jest.spyOn(Platform as { isPad: boolean }, "isPad", "get").mockReturnValue(true);
  await renderMobile(<Queue />);
  await act(async () => controller.show());
  pad.mockRestore();
  const { lead } = readingColumn(width);
  const frame = (part: string) =>
    StyleSheet.flatten(screen.getByTestId(`queue-${part}-frame`).props.style);
  expect(frame("title").left).toBe(lead);
  expect(frame("close").left).toBe(width - lead - 44);
  expect(frame("accessory").right).toBe(lead + 44 + 8);
});
