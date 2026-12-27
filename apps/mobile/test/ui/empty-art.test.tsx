import { EMILIA_ART as art } from "@hackos/shared/mascot-art";
import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

const mockBrand: { BRAND_ARTWORK: { emptyArt: Record<string, readonly string[]> } | null } = {
  BRAND_ARTWORK: null,
};
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/brand-artwork", () => ({
  get BRAND_ARTWORK() {
    return mockBrand.BRAND_ARTWORK;
  },
}));

import { ErrorBoundary } from "@/components/app-error-screen";
import { AuthHeader } from "@/components/auth-ui";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { EmptyState } from "@/components/native-ui";
import { PanePlaceholder } from "@/components/pane-placeholder";
import { ScreenState } from "@/components/screen-state";
import { artFill } from "@/theme/art-fill";
import { navigationCanvas } from "@/theme/colors";
import { renderMobile } from "./render";

const drawn = (kind: string) =>
  screen.queryByTestId(`empty-art-${kind}`, { includeHiddenElements: true });

describe("the mascot on empty screens (H55)", () => {
  beforeEach(() => {
    mockBrand.BRAND_ARTWORK = { emptyArt: art };
  });

  it("draws her on an empty list and on a missing screen", async () => {
    await renderMobile(<EmptyState icon="hammer" art="build" title="No projects" />);
    expect(drawn("build")).toBeTruthy();
    await renderMobile(<ScreenState icon="trophy" title="Not found" />);
    expect(drawn("lost")).toBeTruthy();
  });

  it("crops part of a drawing with a clip path: a nested svg moves what follows it", async () => {
    const cropped = [...new Set(Object.values(art).flat())].filter((one) => one.includes("<svg"));
    expect(cropped).toHaveLength(3);
    for (const drawing of cropped) {
      mockBrand.BRAND_ARTWORK = { emptyArt: { stand: [drawing] } };
      const { toJSON, unmount } = await renderMobile(
        <EmptyState icon="hammer" art="stand" title="Empty" />,
      );
      const tree = JSON.stringify(toJSON());
      expect(tree.match(/"type":"RNSVGSvgView[^"]*"/g)).toHaveLength(1);
      expect(tree).toContain('"type":"RNSVGClipPath"');
      await unmount();
    }
  });

  it("keeps the symbol without a mascot and inside a section, and draws her over a wash", async () => {
    mockBrand.BRAND_ARTWORK = null;
    await renderMobile(<EmptyState icon="hammer" art="build" title="No projects" />);
    expect(drawn("build")).toBeNull();
    mockBrand.BRAND_ARTWORK = { emptyArt: art };
    await renderMobile(
      <InkContext.Provider value={BACKDROP_INK}>
        <EmptyState icon="hammer" art="build" title="No projects" />
      </InkContext.Provider>,
    );
    expect(drawn("build")).toBeTruthy();
    await renderMobile(<EmptyState icon="hammer" title="No projects" />);
    expect(screen.queryByTestId(/^empty-art-/, { includeHiddenElements: true })).toBeNull();
  });

  it("draws her in a header and an unchosen pane, and falls back to their symbols", async () => {
    await renderMobile(<AuthHeader icon="clock" art="build" title="Maintenance" />);
    expect(drawn("build")).toBeTruthy();
    await renderMobile(<PanePlaceholder icon="calendar" art="schedule" title="Choose one" />);
    expect(drawn("schedule")).toBeTruthy();
    mockBrand.BRAND_ARTWORK = null;
    await renderMobile(<AuthHeader icon="clock" art="build" title="Maintenance" />);
    await renderMobile(<PanePlaceholder icon="calendar" art="schedule" title="Choose one" />);
    expect(screen.queryByTestId(/^empty-art-/, { includeHiddenElements: true })).toBeNull();
  });

  it("offers to draw the app again when it breaks, in the person's language", async () => {
    const retry = jest.fn(async () => {});
    await renderMobile(<ErrorBoundary error={new Error("boom")} retry={retry} />);
    expect(drawn("unplugged")).toBeTruthy();
    expect(screen.getByText("The app crashed")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("fills her with the page colour, so nothing shows behind what she holds", () => {
    expect(artFill.light.paper).toBe(navigationCanvas.light);
    expect(artFill.dark.paper).toBe(navigationCanvas.dark);
  });

  it("only uses fills the app knows how to resolve", () => {
    const names = new Set(
      [...JSON.stringify(art).matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name),
    );
    expect([...names].sort()).toEqual(["--background", "--muted"]);
  });
});

describe("an empty page (H55)", () => {
  it("fills the page under what comes before it, and only as the page's content", async () => {
    mockBrand.BRAND_ARTWORK = { emptyArt: art };
    const { unmount } = await renderMobile(
      <EmptyState icon="hammer" art="build" title="No projects" />,
    );
    const box = screen.getByText("No projects").parent;
    const before = StyleSheet.flatten(box?.props.style).minHeight;
    expect(before).toBeGreaterThan(300);
    await fireEvent(box as never, "layout", { nativeEvent: { layout: { y: 100 } } });
    expect(StyleSheet.flatten(screen.getByText("No projects").parent?.props.style).minHeight).toBe(
      before - 100,
    );
    await unmount();
    await renderMobile(<EmptyState icon="hammer" title="No projects" />);
    expect(
      StyleSheet.flatten(screen.getByText("No projects").parent?.props.style).minHeight,
    ).toBeUndefined();
  });
});
