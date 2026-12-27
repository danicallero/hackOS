import { heroTint, pageTint } from "./hero-tint";

describe("hero tint", () => {
  it("fades the logo color to transparent in both schemes", () => {
    for (const dark of [false, true]) {
      expect(heroTint("#3366cc", dark).gradient).toMatch(
        /^linear-gradient\(to bottom, rgba\(\d+,\d+,\d+,0\.\d+\) 0%, rgba\(\d+,\d+,\d+,0\.\d+\) 45%, rgba\(\d+,\d+,\d+,0\) 100%\)$/,
      );
    }
  });

  it("uses the logo color as is in light mode and darkens it in dark mode", () => {
    expect(heroTint("#3366cc", false).gradient).toContain("rgba(51,102,204,0.8)");
    expect(heroTint("#3366cc", true).gradient).toContain("rgba(31,61,122,0.85)");
  });

  it("picks the foreground by luminance", () => {
    // Light mode: the name sits where the gradient has faded, so even a dark tint reads with black.
    expect(heroTint("#001f5c", false).foreground).toBe("black");
    expect(heroTint("#ffe066", false).foreground).toBe("black");
    // Dark mode: the darkened tint over black reads with white.
    expect(heroTint("#001f5c", true).foreground).toBe("white");
    expect(heroTint("#ffe066", true).foreground).toBe("white");
  });

  it("falls back to a neutral tint without a usable colour", () => {
    expect(heroTint(null, false).gradient).toContain("rgba(142,142,147,");
    expect(heroTint("nope", false).gradient).toContain("rgba(142,142,147,");
  });

  // H55, #2067: a person's page asks for the appearance's own status bar icons over this tint.
  it("keeps a page's tint readable under the appearance's status bar icons", () => {
    const linear = (value: number) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ([r, g, b]: number[]) =>
      0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (bits) => `#${[4, 2, 1].map((bit) => (bits & bit ? "ff" : "00")).join("")}`,
    );
    for (const dark of [false, true]) {
      const ground = dark ? [0, 0, 0] : [242, 242, 247];
      for (const color of corners) {
        const [r, g, b, alpha] = (/rgba\(([^)]+)\) 0%/.exec(
          pageTint(color, dark, undefined, true),
        ) ?? [])[1]
          .split(",")
          .map(Number);
        const shown = [r, g, b].map((v, i) => v * alpha + ground[i] * (1 - alpha));
        const page = luminance(shown);
        const ratio = dark ? 1.05 / (page + 0.05) : (page + 0.05) / 0.05;
        expect(ratio).toBeGreaterThan(4.5);
      }
    }
  });
});
