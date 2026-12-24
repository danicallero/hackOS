import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { FilterMenu } from "@/components/filter-menu.ios";

jest.mock("@expo/ui/swift-ui", () => {
  const { View } = require("react-native");
  const Menu = ({ label }: { label: unknown }) => label;
  return { ControlGroup: View, Host: View, Label: View, Menu, RNHostView: View, Section: View };
});
jest.mock("@expo/ui/swift-ui/modifiers", () => ({
  foregroundStyle: () => null,
  menuActionDismissBehavior: () => null,
}));
jest.mock("@/components/glass-icon-button", () => ({ GlassCircle: require("react-native").View }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/theme/colors", () => ({ colors: {} }));

async function sideOf(embedded: boolean) {
  const view = await render(
    <FilterMenu
      accessibilityLabel="Filter"
      active={false}
      embedded={embedded}
      items={[]}
      onSelect={() => {}}
    />,
  );
  const { height, width } = StyleSheet.flatten(view.getByLabelText("Filter").props.style);
  expect(height).toBe(width);
  return width;
}

it("is 48 points in a bar item, where UIKit leaves a smaller one out, and 44 alone (H47)", async () => {
  expect(await sideOf(true)).toBe(48);
  expect(await sideOf(false)).toBe(44);
});
