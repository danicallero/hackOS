import { safeBack, transparentDetailHeaderOptions } from "./navigation";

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

describe("sheet size", () => {
  it("keeps content sheets compact and makes creators and editors whole-screen", () => {
    const { SHEET_SIZE } = jest.requireActual("./navigation") as typeof import("./navigation");
    expect(SHEET_SIZE["/glass-sheet"]).toBe("compact");
    expect(SHEET_SIZE["/form-sheet"]).toBe("compact");
    expect(SHEET_SIZE["/form-screen"]).toBe("full");
  });
});
