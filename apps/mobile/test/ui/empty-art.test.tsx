import { EMILIA_APP_ART, EMILIA_ART } from "@hackos/shared/mascot-art";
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

import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { EmptyState } from "@/components/native-ui";
import { ScreenState } from "@/components/screen-state";
import { artFill } from "@/theme/art-fill";
import { navigationCanvas } from "@/theme/colors";
import { renderMobile } from "./render";

const art = { ...EMILIA_ART, ...EMILIA_APP_ART };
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
