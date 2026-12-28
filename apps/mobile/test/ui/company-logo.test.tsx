import { act } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
import { Medallion } from "@/components/company-album";
import { Logo } from "@/components/company-logo";
import { colors } from "@/theme/colors";
import { renderMobile } from "./render";

let mockDark = true;
let mockBleed = false;
jest.mock("@/components/useColorScheme", () => ({
  useColorScheme: () => (mockDark ? "dark" : "light"),
}));
jest.mock("@/lib/api", () => ({ getCurrentSessionCookie: () => "" }));
jest.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
jest.mock("@/lib/image-tint", () => ({
  prefetchImageTint: jest.fn(),
  useImageBleed: () => mockBleed,
}));

const ITEM = {
  enterpriseId: 1,
  name: "Company",
  logoUrl: "https://logo/light.png",
  logoNegativeUrl: null,
  entry: null,
  description: null,
  website: null,
  challenges: [],
};

beforeEach(() => {
  mockDark = true;
  mockBleed = false;
});

const art = (view: Awaited<ReturnType<typeof renderMobile>>) =>
  view.container.queryAll((node) => !!node.props.source)[0];

it.each([true, false])("selects the company artwork for dark=%s (H44)", async (dark) => {
  mockDark = dark;
  const view = await renderMobile(
    <Logo
      size={44}
      profile={{
        logoUrl: "https://logo/light.png",
        logoNegativeUrl: "https://logo/dark.png",
      }}
    />,
  );
  expect(JSON.stringify(art(view).props.source)).toContain("https://logo/light.png");
});

it("keeps positive-only logos on a bordered white tile in dark mode (H44)", async () => {
  const view = await renderMobile(
    <Logo size={44} profile={{ logoUrl: "https://logo/light.png" }} />,
  );
  const tile = view.container.queryAll(
    (node) => StyleSheet.flatten(node.props.style)?.width === 44,
  )[0];
  expect(StyleSheet.flatten(tile.props.style)).toMatchObject({
    backgroundColor: colors.accentText,
    borderWidth: StyleSheet.hairlineWidth,
  });
});

it.each([true, false])("adds margin only to edge-touching artwork: %s (H44)", async (bleed) => {
  mockBleed = bleed;
  const view = await renderMobile(
    <Logo size={44} profile={{ logoUrl: "https://logo/light.png" }} />,
  );
  expect(StyleSheet.flatten(art(view).props.style).width).toBeCloseTo(bleed ? 31.08 : 37);
});

it("keeps the artwork out of the margin another tile covers (H48)", async () => {
  const view = await renderMobile(<Logo size={40} clear={6} profile={ITEM} />);
  expect(StyleSheet.flatten(art(view).props.style).width).toBe(28);
});

it("matches the album logo corners to the company detail (H44)", async () => {
  const grid = await renderMobile(<Medallion item={ITEM} size={88} collected />);
  const detail = await renderMobile(<Logo profile={ITEM} size={96} />);
  const tile = (view: Awaited<ReturnType<typeof renderMobile>>, size: number) =>
    StyleSheet.flatten(
      view.container.queryAll(
        (node) =>
          StyleSheet.flatten(node.props.style)?.width === size &&
          StyleSheet.flatten(node.props.style)?.borderRadius != null,
      )[0].props.style,
    );
  expect(tile(grid, 88).borderRadius).toBe(tile(detail, 96).borderRadius);
});

it.each([
  [true, 1],
  [false, 0.5],
])("draws an example company in place of the building, faded until collected: %s (#935)", async (collected, opacity) => {
  const example = { ...ITEM, logoUrl: null };
  const view = await renderMobile(
    <Medallion item={example} size={72} collected={collected} art={<View testID="example" />} />,
  );
  const drawing = view.getByTestId("example", { includeHiddenElements: true });
  expect(StyleSheet.flatten(drawing.parent?.props.style)).toMatchObject({ opacity });
});

it("keeps the building until the logo loads, and never under it (H44)", async () => {
  const view = await renderMobile(<Logo size={44} profile={{ logoUrl: "https://logo/a.png" }} />);
  const standIn = () =>
    StyleSheet.flatten(
      view.container.queryAll(
        (node) =>
          StyleSheet.flatten(node.props.style)?.alignItems === "center" &&
          node.props.pointerEvents === "none",
      )[0].props.style,
    ).opacity;
  expect(standIn()).toBe(1);
  await act(async () => art(view).props.onLoad({ nativeEvent: {} }));
  expect(standIn()).toBe(0);
});
