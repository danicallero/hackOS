/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

jest.mock("@/lib/auth-client", () => ({ authClient: {} }));

import { FloatingDock } from "@/components/floating-dock";
import { PagedTutorial } from "@/components/paged-tutorial";
import { StepNavigationRow } from "@/components/step-navigation-row";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { renderMobile } from "./render";

const layout = (height: number) => ({
  nativeEvent: { layout: { height, width: 390, x: 0, y: 0 } },
});

describe("FloatingDock (H55)", () => {
  it("floats over the scroll and reports the room its content has to leave", async () => {
    const onHeight = jest.fn();
    await renderMobile(
      <FloatingDock wash="activity" height={0} onHeight={onHeight}>
        <Text>Next</Text>
      </FloatingDock>,
    );
    const dock = screen.getByTestId("floating-dock");
    expect(StyleSheet.flatten(dock.props.style)).toMatchObject({ bottom: 0, position: "absolute" });
    await fireEvent(dock, "layout", layout(140));
    expect(onHeight).toHaveBeenLastCalledWith(140);
  });

  it("lets a tutorial's last line scroll clear above the buttons", async () => {
    const errors = jest.spyOn(console, "error");
    await renderMobile(
      <PagedTutorial
        visible
        onDismiss={jest.fn()}
        steps={[{ key: "a", symbol: "bell", title: "Title", body: "Body", example: null }]}
      />,
    );
    const room = () =>
      StyleSheet.flatten(screen.getByTestId("tutorial-scroll").props.contentContainerStyle)
        .paddingBottom as number;
    const before = room();
    await fireEvent(screen.getByTestId("floating-dock"), "layout", layout(140));
    expect(room() - before).toBe(140);
    expect(errors.mock.calls.flat().join()).not.toContain("same key");
    errors.mockRestore();
  });

  it("lets the step buttons grow with the text instead of cutting it", async () => {
    await renderMobile(<StepNavigationRow primary={{ label: "Next", onPress: jest.fn() }} />);
    const style = StyleSheet.flatten(screen.getByRole("button", { name: "Next" }).props.style);
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });

  it("keeps every step navigation row in a floating dock, never under a clipped scroll", () => {
    const dir = join(__dirname, "../../components");
    const offenders = readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) => {
        const source = readFileSync(join(dir, file), "utf8");
        return source.includes("<StepNavigationRow") && !source.includes("<FloatingDock");
      });
    expect(offenders).toEqual([]);
  });

  it("anchors the bottom edge's wash to the end of the window, also above the keyboard", async () => {
    const anchor = () => {
      const band = screen.getByTestId("edge-backdrop", { includeHiddenElements: true });
      return StyleSheet.flatten(band.props.style).bottom;
    };
    const { rerender } = await renderMobile(
      <TopEdgeBlur edge="bottom" height={120} backdrop={<Text>w</Text>} />,
    );
    expect(anchor()).toBeCloseTo(0);
    await rerender(
      <TopEdgeBlur edge="bottom" below={300} height={120} backdrop={<Text>w</Text>} />,
    );
    expect(anchor()).toBe(-300);
  });
});
