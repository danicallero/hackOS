import { readFileSync } from "node:fs";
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

import { SystemBars } from "@/components/system-bars";

describe("SystemBars (H55, #1948)", () => {
  it("follows the appearance in both Android bars", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await render(<SystemBars />);
    expect(mockStatus).toHaveBeenCalledWith({ style: "auto" });
    expect(mockNavigation).toHaveBeenCalledWith({ style: "auto" });
  });

  it("stands in the root layout, before any route can ask for its own", () => {
    const layout = readFileSync(join(__dirname, "../../app/_layout.tsx"), "utf8");
    expect(layout.indexOf("<SystemBars />")).toBeGreaterThan(-1);
    expect(layout.indexOf("<SystemBars />")).toBeLessThan(layout.indexOf("<RootLayoutSession />"));
  });
});
