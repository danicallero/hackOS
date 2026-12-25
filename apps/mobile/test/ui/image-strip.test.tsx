import { screen } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
import { ImageStrip } from "@/components/image-strip";
import { useParticipantLayout } from "@/theme/layout-participant";
import { paintedSpan } from "./painted-span";
import { renderMobile } from "./render";

let mockWidth = 390;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 1180, scale: 2, fontScale: 1 }),
}));

function Page() {
  const { content } = useParticipantLayout("list");
  return (
    <View testID="column" style={content}>
      <ImageStrip tileWidth={272}>
        <View />
      </ImageStrip>
    </View>
  );
}

it.each([
  ["iPhone", 390],
  ["iPad portrait", 820],
  ["iPad landscape", 1180],
])("runs to both window edges with its first tile on the rows' line: %s (H55, #1974)", async (_, width) => {
  mockWidth = width;
  await renderMobile(<Page />);
  const column = StyleSheet.flatten(screen.getByTestId("column").props.style);
  const strip = screen.getByTestId("strip").props;
  const bleed = -StyleSheet.flatten(strip.style).marginLeft;
  const rows = (width - Math.min(width, column.maxWidth)) / 2 + column.paddingHorizontal;
  expect(bleed).toBe(rows);
  expect(-StyleSheet.flatten(strip.style).marginRight).toBe(rows);
  expect(StyleSheet.flatten(strip.contentContainerStyle)).toMatchObject({
    paddingLeft: rows,
    paddingRight: rows,
  });
});

it.each([
  ["folded", 466],
  ["unfolded", 951],
])("runs under the Duo's side column: %s (H16, H55, #1916)", async (_, width) => {
  mockWidth = width;
  const page = { left: 0, right: 84 };
  await renderMobile(<Page />, { insets: page });
  expect(paintedSpan("strip", width, page)).toEqual({ left: 0, right: width });
});
