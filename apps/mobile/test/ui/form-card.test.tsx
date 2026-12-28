import { fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, View } from "react-native";
import { screenGutter } from "@/theme/layout";
import { renderMobile } from "./render";

let mockSideInsets = { left: 0, right: 0 };
jest.mock("@/lib/vertical-bar-edge", () => ({
  SideInsetsAppliedContext: require("react").createContext(false),
  SurfaceInsetsContext: require("react").createContext(null),
  useCardChromeTop: () => 47 + 18,
  useSideInsets: () => mockSideInsets,
}));
const mockStatusBar = jest.fn((_props: { style: string }) => null);
jest.mock("expo-status-bar", () => ({
  StatusBar: (props: { style: string }) => mockStatusBar(props),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));

import { FormCard, IMMERSIVE_HEADER_BAND, RisingFormCard } from "@/components/form-card";

function Card({ dirty, onClosed }: { dirty: boolean; onClosed: () => void }) {
  return (
    <RisingFormCard dirty={dirty} onClosed={onClosed}>
      <FormCard
        ambient={<View testID="wash" style={StyleSheet.absoluteFill} />}
        onClose={onClosed}
        onSave={() => {}}
        saveDisabled={false}
        saving={false}
        scrollTestID="form-card-scroll"
        title="Edit profile"
      >
        <View />
      </FormCard>
    </RisingFormCard>
  );
}

describe("FormCard (H55, #935)", () => {
  it("keeps the clock readable on its dark wash without the rising route (#1948)", async () => {
    await renderMobile(
      <FormCard
        onClose={() => {}}
        onSave={() => {}}
        saveDisabled={false}
        saving={false}
        title="New"
        ambient={null}
      >
        <View />
      </FormCard>,
    );
    expect(mockStatusBar).toHaveBeenCalledWith({ style: "light" });
  });

  afterEach(() => {
    mockSideInsets = { left: 0, right: 0 };
  });

  it("runs the wash under the side column and keeps the rows clear of it", async () => {
    mockSideInsets = { left: 0, right: 64 };
    await renderMobile(<Card dirty={false} onClosed={jest.fn()} />);
    expect(StyleSheet.flatten(screen.getAllByTestId("wash")[0].props.style)).toMatchObject({
      left: 0,
      right: 0,
    });
    const rows = StyleSheet.flatten(
      screen.getByTestId("form-card-scroll").props.contentContainerStyle,
    );
    const gutter = screenGutter(Dimensions.get("window").width);
    expect(rows.paddingLeft).toBe(gutter);
    expect(rows.paddingRight).toBe(gutter + 64);
    expect(rows.paddingTop).toBe(47 + 18 + IMMERSIVE_HEADER_BAND);
  });

  it("paints its header with the card's wash, so no row shows as a box behind the title", async () => {
    await renderMobile(<Card dirty={false} onClosed={jest.fn()} />);
    expect(screen.getByTestId("edge-backdrop")).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toContain('"intensity"');
  });

  it("centers the title between the X and the checkmark at the card's chrome top", async () => {
    await renderMobile(<Card dirty={false} onClosed={jest.fn()} />);
    const title = screen.getByRole("header", { name: "Edit profile" });
    expect(StyleSheet.flatten(title.props.style).textAlign).toBe("center");
    const box = StyleSheet.flatten(title.parent?.props.style);
    expect(box.top).toBe(47 + 18);
    expect(box.left).toBe(box.right);
    expect(screen.getByRole("button", { name: "cancel" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "save" })).toBeTruthy();
  });

  it("leaves the route once from the X, clean (after its slide) or through the route's guard", async () => {
    const clean = jest.fn();
    await renderMobile(<Card dirty={false} onClosed={clean} />);
    await fireEvent.press(screen.getByRole("button", { name: "cancel" }));
    expect(clean).toHaveBeenCalledTimes(1);

    const dirty = jest.fn();
    await screen.unmount();
    await renderMobile(<Card dirty onClosed={dirty} />);
    await fireEvent.press(screen.getByRole("button", { name: "cancel" }));
    expect(dirty).toHaveBeenCalledTimes(1);
  });

  it("has no checkmark when the form saves itself, and the X only closes", async () => {
    const closed = jest.fn();
    await renderMobile(
      <RisingFormCard onClosed={closed}>
        <FormCard ambient={null} onClose={closed} title="Profile">
          <View />
        </FormCard>
      </RisingFormCard>,
    );
    expect(screen.queryByRole("button", { name: "save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "cancel" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "close" }));
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
