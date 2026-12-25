import { render, screen } from "@testing-library/react-native";
import { Platform, Text, View } from "react-native";
import { SymbolView } from "@/components/symbol";

jest.mock("expo-symbols", () => {
  const { View: NativeView } = jest.requireActual("react-native");
  return { SymbolView: (props: object) => <NativeView {...props} testID="drawing" /> };
});

/** #1948: a row without a label of its own read "add, Añadir enlace". */
describe.each(["ios", "android"] as const)("a symbol inside a row on %s", (os) => {
  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", os);
  });

  it.each(["plus.circle.fill", "bell.badge"] as const)("%s is not read", async (name) => {
    await render(
      <View accessible>
        <SymbolView name={name} />
        <Text>Añadir enlace</Text>
      </View>,
    );
    expect(screen.queryByTestId("drawing")).toBeNull();
    expect(screen.getByTestId("drawing", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Añadir enlace")).toBeVisible();
  });

  it("is read by the label it is given", async () => {
    await render(<SymbolView name="checkmark.seal.fill" accessibilityLabel="Verificado" />);
    expect(screen.getByLabelText("Verificado").props.accessible).toBe(true);
  });
});
