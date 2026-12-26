import type * as ColorsModule from "@/theme/colors";

export type Palette = typeof ColorsModule.colors;
export type Scheme = "light" | "dark";

export function androidPalette(scheme: Scheme): Palette {
  let palette: Palette | undefined;
  jest.isolateModules(() => {
    const native = require("react-native");
    jest.replaceProperty(native.Platform, "OS", "android");
    jest.spyOn(native.Appearance, "getColorScheme").mockReturnValue(scheme);
    // Each Android token resolves when it is read, so copy them while the scheme holds.
    palette = { ...require("@/theme/colors").colors };
  });
  jest.restoreAllMocks();
  return palette as Palette;
}
