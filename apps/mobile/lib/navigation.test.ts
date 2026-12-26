import {
  glassSheetOptions,
  safeBack,
  transparentDetailHeaderOptions,
} from "@/components/navigation";

describe("safeBack", () => {
  it("pops an existing stack entry", () => {
    const router = {
      back: jest.fn(),
      canGoBack: jest.fn(() => true),
      replace: jest.fn(),
    };

    safeBack(router, "/(tabs)/scan");

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("replaces a directly opened route with its owning surface", () => {
    const router = {
      back: jest.fn(),
      canGoBack: jest.fn(() => false),
      replace: jest.fn(),
    };

    safeBack(router, "/(tabs)/scan");

    expect(router.replace).toHaveBeenCalledWith("/(tabs)/scan");
    expect(router.back).not.toHaveBeenCalled();
  });
});

describe("minimal native back labels", () => {
  it("keeps the previous page title available for hover labels", () => {
    expect(transparentDetailHeaderOptions.headerBackButtonDisplayMode).toBe("minimal");
    expect(transparentDetailHeaderOptions).not.toHaveProperty("headerBackTitle");
  });
});

describe("a page that draws its own title (H55)", () => {
  function headerOn(platform: "android" | "ios"): Record<string, unknown> {
    let options: Record<string, unknown> = {};
    jest.isolateModules(() => {
      jest.requireActual("react-native").Platform.OS = platform;
      options = jest.requireActual("@/components/navigation").transparentDetailHeaderOptions;
    });
    return options;
  }

  it("leaves the bar of Android without one", () => {
    expect(headerOn("android").headerTitle).toBe("");
  });

  it("puts a silent view in its place on iOS, where the title still names the menu of Back", () => {
    const { headerTitle } = headerOn("ios");
    expect((headerTitle as () => { props: object })().props).toMatchObject({
      accessibilityElementsHidden: true,
    });
  });
});

describe("sheet size", () => {
  it("keeps content sheets compact and makes creators and editors whole-screen", () => {
    const { SHEET_SIZE } = jest.requireActual(
      "@/components/navigation",
    ) as typeof import("@/components/navigation");
    expect(SHEET_SIZE["/glass-sheet"]).toBe("compact");
    expect(SHEET_SIZE["/form-sheet"]).toBe("compact");
    expect(SHEET_SIZE["/form-screen"]).toBe("full");
  });
});

describe("glassSheetOptions", () => {
  const expo = process.env.EXPO_OS;
  beforeEach(() => {
    process.env.EXPO_OS = "ios";
  });
  afterEach(() => {
    process.env.EXPO_OS = expo;
  });

  it("keeps the two resizable stops by default", () => {
    expect(glassSheetOptions({}).sheetAllowedDetents).toEqual([0.6, 0.95]);
  });

  it("runs the content under the bar only where the system insets it (H55, #1935)", () => {
    for (const [os, transparent] of [
      ["ios", true],
      ["android", false],
    ] as const) {
      jest.isolateModules(() => {
        const { Platform } = jest.requireActual("react-native") as typeof import("react-native");
        Platform.OS = os;
        const navigation = jest.requireActual(
          "@/components/navigation",
        ) as typeof import("@/components/navigation");
        const options = navigation.glassSheetOptions({ backgroundColor: "red" });
        expect(options.headerTransparent).toBe(transparent);
        // An opaque bar has the color of the sheet's content (#1977).
        expect("headerStyle" in options ? options.headerStyle : null).toEqual(
          transparent ? null : { backgroundColor: "red" },
        );
      });
    }
  });

  it("opens a full-height sheet to its single top stop", () => {
    const options = glassSheetOptions({}, { fullHeight: true });
    expect(options.sheetAllowedDetents).toEqual([0.95]);
    expect(options.sheetInitialDetentIndex).toBe(0);
    expect(options.sheetGrabberVisible).toBe(true);
  });
});
