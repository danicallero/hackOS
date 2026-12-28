import { screen, within } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { ScrollBarTitle } from "@/components/floating-title";
import { NO_SIDE_REGION, type SideRegion, SideRegionProvider } from "@/lib/side-region";
import { colors } from "@/theme/colors";
import { SCREEN_TITLE_CENTER } from "@/theme/screen-title";
import { renderMobile, testMetrics } from "./render";

const COLUMN: SideRegion = { edge: "right", size: 84 };

async function renderTitle(
  region: SideRegion,
  props: Partial<ComponentProps<typeof ScrollBarTitle>> = {},
) {
  await renderMobile(
    <SideRegionProvider value={region}>
      <View testID="page">
        <ScrollBarTitle
          backdrop={<View testID="page-wash" />}
          end={16}
          hero={<View testID="page-hero" />}
          progress={{ value: 1 } as never}
          scrollY={{ value: 120 } as never}
          subtitle="Submitted"
          title="CampusConnect"
          {...props}
        />
      </View>
    </SideRegionProvider>,
    { insets: region.edge ? { top: 0, right: region.size } : undefined },
  );
}

/** The page's direct child that holds what `match` finds. */
function layerOf(match: (layer: ReturnType<typeof within>) => unknown) {
  const layer = screen
    .getByTestId("page")
    .children.filter((child) => typeof child !== "string")
    .find((child) => match(within(child)));
  if (!layer) throw new Error("no layer matches");
  const style = StyleSheet.flatten(layer.props.style);
  return { ...style, bottom: style.top + style.height };
}
const band = () => layerOf((layer) => layer.queryByTestId("page-wash"));
const title = () => layerOf((layer) => layer.queryByRole("header"));

describe("the line of a scrolled title, on Back's (H55, #1935)", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["ios", false, 22],
    ["android", false, 28],
    ["ios", true, 22],
    ["android", true, 22],
  ] as const)("on %s with a floating Back %s", async (os, floatingBack, centre) => {
    jest.replaceProperty(Platform, "OS", os);
    await renderTitle(NO_SIDE_REGION, { floatingBack });
    expect(title().top + title().height / 2).toBe(testMetrics.insets.top + centre);
  });
});

describe("the band behind a scrolled title (H18, H61, H55, #1915)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("paints the page's wash behind the whole title beside a side column", async () => {
    await renderTitle(COLUMN);
    expect(band().bottom).toBeGreaterThanOrEqual(title().bottom);
    expect(band().zIndex).toBeLessThan(title().zIndex);
  });

  it("paints the hero where the scroll left it, so the band is the page's own color", async () => {
    await renderTitle(COLUMN);
    const hero = screen.getByTestId("page-hero").parent;
    expect(StyleSheet.flatten(hero?.props.style).transform).toEqual([{ translateY: -120 }]);
  });

  it("runs under the column on a page the route pads, with no seam at its edge", async () => {
    await renderTitle(COLUMN, { padded: true });
    expect(band().right).toBe(-COLUMN.size);
    expect(title().right).toBe(16);
  });

  it("levels the title with the buttons iOS leaves in the bar", async () => {
    await renderTitle(COLUMN, { besideBarItems: true });
    expect(title().top + title().height / 2).toBe(SCREEN_TITLE_CENTER);
    expect(band().bottom).toBeGreaterThanOrEqual(title().bottom);
  });

  it.each([
    ["with a wash", <View key="wash" testID="page-wash" />],
    ["on a plain page", null],
  ])("paints the band under a native bar too, never a blur alone, %s", async (_page, backdrop) => {
    await renderTitle(NO_SIDE_REGION, { backdrop });
    expect(screen.getByTestId("edge-backdrop")).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toContain('"intensity"');
  });

  it("shows the band before the title on Android too, so nothing passes over the clock", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await renderTitle(NO_SIDE_REGION, {
      progress: { value: 0 } as never,
      bandProgress: { value: 1 } as never,
    });
    const [layer] = screen.getByTestId("page").children;
    if (!layer || typeof layer === "string") throw new Error("no band");
    expect(StyleSheet.flatten(layer.props.style).opacity).toBe(1);
    expect(title().opacity).toBe(0);
  });

  it("stops the band where dates are pinned under the bar, solid to its end", async () => {
    await renderTitle(NO_SIDE_REGION, { pinnedAt: 102 });
    const solid = StyleSheet.flatten(screen.getByTestId("edge-backdrop").props.style);
    expect(solid).toMatchObject({ backgroundColor: colors.background, height: 102, top: 0 });
    expect(solid.height).toBeGreaterThanOrEqual(title().bottom);
  });
});
