import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockStatus = jest.fn((_props: { style: string }) => null);
const mockNavigation = jest.fn((_props: { style: string }) => null);
jest.mock("expo-status-bar", () => ({
  StatusBar: (props: { style: string }) => mockStatus(props),
}));
jest.mock("expo-navigation-bar", () => ({
  NavigationBar: (props: { style: string }) => mockNavigation(props),
}));

import { DarkPageBars, SystemBars } from "@/components/system-bars";

describe("SystemBars (H55, #1948)", () => {
  it("follows the appearance in both Android bars", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await render(<SystemBars />);
    expect(mockStatus).toHaveBeenCalledWith({ style: "auto" });
    expect(mockNavigation).toHaveBeenCalledWith({ style: "auto" });
  });

  it("lights both Android bars on a dark page (#1997)", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await render(<DarkPageBars />);
    expect(mockStatus).toHaveBeenLastCalledWith({ style: "light" });
    expect(mockNavigation).toHaveBeenLastCalledWith({ style: "light" });
  });

  it("leaves no dark page that lights the clock alone (#1997)", () => {
    const components = join(__dirname, "../../components");
    const alone = readdirSync(components, { recursive: true, encoding: "utf8" }).filter(
      (file) =>
        file.endsWith(".tsx") &&
        file !== "system-bars.tsx" &&
        readFileSync(join(components, file), "utf8").includes('<StatusBar style="light" />'),
    );
    expect(alone).toEqual([]);
  });

  it("stands in the root layout, before any route can ask for its own", () => {
    const layout = readFileSync(join(__dirname, "../../app/_layout.tsx"), "utf8");
    expect(layout.indexOf("<SystemBars />")).toBeGreaterThan(-1);
    expect(layout.indexOf("<SystemBars />")).toBeLessThan(layout.indexOf("<RootLayoutSession />"));
  });
});
