import en from "@hackos/shared/locales/en/mobile.json";
import es from "@hackos/shared/locales/es/mobile.json";
import gl from "@hackos/shared/locales/gl/mobile.json";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

type MockNode = { type: string; props: Record<string, unknown>; children: MockNode[] | null };

jest.mock("@expo/ui/swift-ui", () => {
  const { createElement } = require("react");
  const { Text, View } = require("react-native");
  const stand =
    (name: string, host = View) =>
    (props: object) =>
      createElement(host, { ...props, swiftUi: name });
  return {
    Button: stand("Button"),
    Host: stand("Host"),
    HStack: stand("HStack"),
    Image: stand("Image"),
    Label: stand("Label"),
    Text: stand("Text", Text),
    VStack: stand("VStack"),
  };
});
jest.mock("@expo/ui/swift-ui/modifiers", () => {
  const modifier = (name: string) => (value: unknown) => ({ name, value });
  return {
    accessibilityHidden: modifier("accessibilityHidden"),
    buttonBorderShape: modifier("buttonBorderShape"),
    buttonStyle: modifier("buttonStyle"),
    controlSize: modifier("controlSize"),
    disabled: modifier("disabled"),
    dynamicTypeSize: modifier("dynamicTypeSize"),
    font: modifier("font"),
    frame: modifier("frame"),
    multilineTextAlignment: modifier("multilineTextAlignment"),
    padding: modifier("padding"),
  };
});
jest.mock("@/components/glass-view", () => ({
  GlassView: require("react-native").View,
  isRealLiquidGlassAvailable: () => true,
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/theme/colors", () => ({
  colors: { label: "black", primaryAction: "blue", primaryActionText: "white" },
}));

const actions = [
  { label: "Ver personas", icon: "person" as const, onPress: () => {} },
  { label: "Abrir cámara", icon: "camera" as const, onPress: () => {} },
  { label: "Introducir código manualmente", icon: "keyboard" as const, onPress: () => {} },
];

function nodes(name: string): MockNode[] {
  const found: MockNode[] = [];
  const visit = (node: MockNode | string) => {
    if (typeof node === "string") return;
    if (node.props.swiftUi === name) found.push(node);
    node.children?.forEach(visit);
  };
  visit(screen.toJSON() as unknown as MockNode);
  return found;
}

describe("a row of scanner actions shares the tallest height (H25, #1895)", () => {
  it.each([
    "large",
    "regular",
    "compact",
  ] as const)("iOS lays the %s row out in one Host whose buttons fill its height", async (size) => {
    const { ScannerActionRow } = require("@/components/scanner-action-button.ios");
    await render(<ScannerActionRow actions={actions} size={size} />);
    expect(nodes("Host")).toHaveLength(1);
    expect(nodes("Host")[0]?.props.matchContents).toEqual({ vertical: true });
    expect(nodes("HStack")[0]?.children).toHaveLength(actions.length);
    const contents = nodes(size === "compact" ? "VStack" : "Label");
    expect(contents).toHaveLength(actions.length);
    for (const content of contents) {
      expect(content.props.modifiers).toContainEqual({
        name: "frame",
        value: expect.objectContaining({ maxHeight: Infinity, maxWidth: Infinity }),
      });
    }
  });

  it.each([
    "large",
    "regular",
    "compact",
  ] as const)("Android fills the %s row from the glass to the touch target", async (size) => {
    const { ScannerActionRow } = jest.requireActual("@/components/scanner-action-button.tsx");
    await render(<ScannerActionRow actions={actions} size={size} />);
    for (const { label } of actions) {
      const target = screen.getByRole("button", { name: label });
      expect(StyleSheet.flatten(target.props.style)).toMatchObject({ flexGrow: 1 });
      const glass = target.parent;
      expect(StyleSheet.flatten(glass?.props.style)).toMatchObject({ flexGrow: 1 });
      const cell = glass?.parent;
      expect(StyleSheet.flatten(cell?.props.style)).toEqual({ flex: 1 });
      expect(StyleSheet.flatten(cell?.parent?.props.style).alignItems).toBeUndefined();
    }
  });
});

describe("compact scanner actions put the icon over the label (H22-H26, #1907)", () => {
  it("stacks a silent icon and a wrapping label on iOS, level across the row", async () => {
    const { ScannerActionRow } = require("@/components/scanner-action-button.ios");
    await render(<ScannerActionRow actions={actions} size="compact" />);
    expect(nodes("Label")).toHaveLength(0);
    const stacks = nodes("VStack");
    expect(stacks).toHaveLength(actions.length);
    stacks.forEach((stack, index) => {
      expect(stack.children?.map((child) => child.props.swiftUi)).toEqual(["Image", "Text"]);
      expect(stack.children?.[0]?.props.modifiers).toContainEqual(
        expect.objectContaining({ name: "accessibilityHidden" }),
      );
      expect(stack.children?.[1]?.children).toEqual([actions[index]?.label]);
      expect(stack.props.modifiers).toContainEqual({
        name: "frame",
        value: expect.objectContaining({ alignment: "top" }),
      });
    });
  });

  it.each(
    Object.entries({ en, es, gl }),
  )("keeps every %s word short enough for a third of a narrow pane", (_, copy) => {
    const words = [copy.scannerViewPeople, copy.scannerCamera, copy.scannerEnterCode].flatMap(
      (label) => label.split(" "),
    );
    expect(Math.max(...words.map((word) => word.length))).toBeLessThanOrEqual(8);
  });
});
