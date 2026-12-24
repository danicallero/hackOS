import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

type MockNode = { type: string; props: Record<string, unknown>; children: MockNode[] | null };

jest.mock("@expo/ui/swift-ui", () => {
  const { createElement } = require("react");
  const { View } = require("react-native");
  const stand = (name: string) => (props: object) =>
    createElement(View, { ...props, swiftUi: name });
  return {
    Button: stand("Button"),
    Host: stand("Host"),
    HStack: stand("HStack"),
    Label: stand("Label"),
  };
});
jest.mock("@expo/ui/swift-ui/modifiers", () => {
  const modifier = (name: string) => (value: unknown) => ({ name, value });
  return {
    buttonStyle: modifier("buttonStyle"),
    controlSize: modifier("controlSize"),
    disabled: modifier("disabled"),
    frame: modifier("frame"),
  };
});
jest.mock("@/components/glass-view", () => ({ GlassView: require("react-native").View }));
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
    for (const label of nodes("Label")) {
      expect(label.props.modifiers).toContainEqual({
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
