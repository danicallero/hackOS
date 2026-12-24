import { screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, Text } from "react-native";
import { TitleLine } from "@/components/title-line";
import { renderMobile } from "./render";

const initialWindow = Dimensions.get("window");
const initialScreen = Dimensions.get("screen");

function setFontScale(fontScale: number) {
  Dimensions.set({
    window: { ...initialWindow, fontScale },
    screen: { ...initialScreen, fontScale },
  });
}

afterEach(() => setFontScale(initialWindow.fontScale));

const line = (trailing: string | null = "Comida") => (
  <TitleLine style={{ flex: 1 }} trailing={trailing ? <Text>{trailing}</Text> : null}>
    <Text>Comida del sábado</Text>
  </TitleLine>
);

const box = (text: string) => screen.getByText(text).parent;

describe("TitleLine (#1914)", () => {
  // React Native's multipliers for iOS Large, xxxLarge, AX1 and AX5.
  it.each([1, 1.353])("keeps both on one line at the standard size %s", async (fontScale) => {
    setFontScale(fontScale);
    await renderMobile(line());

    // Without the explicit shrink, a long name pushed what follows it out of the row.
    expect(StyleSheet.flatten(box("Comida del sábado")?.props.style)).toMatchObject({
      flex: 1,
      flexShrink: 1,
    });
    const row = StyleSheet.flatten(box("Comida del sábado")?.parent?.props.style);
    expect(row).toMatchObject({
      alignItems: "center",
      flex: 1,
      flexDirection: "row",
      flexShrink: 1,
    });
  });

  it.each([1.786, 3.571])("puts the trailing part under the name at %s", async (fontScale) => {
    setFontScale(fontScale);
    await renderMobile(line());

    // A flexed name in a column of automatic height would collapse to nothing.
    expect(StyleSheet.flatten(box("Comida del sábado")?.props.style)?.flex).toBeUndefined();
    const column = StyleSheet.flatten(box("Comida del sábado")?.parent?.props.style);
    expect(column).toMatchObject({ flex: 1 });
    expect(column.flexDirection).toBeUndefined();
    expect(StyleSheet.flatten(box("Comida")?.props.style).alignItems).toBe("flex-start");
  });

  it("leaves no gap for a missing trailing part", async () => {
    setFontScale(3.571);
    await renderMobile(line(null));

    expect(box("Comida del sábado")?.parent?.children).toHaveLength(1);
  });
});
