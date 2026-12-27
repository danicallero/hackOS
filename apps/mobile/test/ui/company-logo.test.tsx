import { StyleSheet } from "react-native";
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
  expect(JSON.stringify(art(view).props.source)).toContain(
    dark ? "https://logo/dark.png" : "https://logo/light.png",
  );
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
