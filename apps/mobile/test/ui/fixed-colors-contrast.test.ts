import { colors, fixedTitle, navigationCanvas } from "@/theme/colors";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("fixed colours hold 4.5:1 (H55)", () => {
  it("bar titles read on the navigation canvas in both schemes", () => {
    expect(ratio(fixedTitle.light, navigationCanvas.light)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(fixedTitle.dark, navigationCanvas.dark)).toBeGreaterThanOrEqual(4.5);
  });

  it("the badge label reads on the destructive fill", () => {
    expect(
      ratio(colors.onBadge as string, colors.destructiveFill as string),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
