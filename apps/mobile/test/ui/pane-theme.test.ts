import { paneTheme } from "@/components/pane-native-stack.ios";

describe("paneTheme", () => {
  it("paints no background for a transparent pane so the wash shows through (H4)", () => {
    expect(paneTheme("light", true).colors.background).toBe("transparent");
    expect(paneTheme("dark", true).colors.background).toBe("transparent");
  });

  it("keeps the theme background for an opaque pane", () => {
    expect(paneTheme("light", false).colors.background).not.toBe("transparent");
  });
});
