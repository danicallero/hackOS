import { rubberBand, shouldDismissCard } from "./card-dismiss";

const HEIGHT = 850;

describe("pulling the creator down (H59)", () => {
  it("stays after a small slide, even a quick one", () => {
    expect(shouldDismissCard(60, 300, HEIGHT)).toBe(false);
    expect(shouldDismissCard(30, 3000, HEIGHT)).toBe(false);
    expect(shouldDismissCard(200, 100, HEIGHT)).toBe(false);
  });

  it("closes on a decided flick or a long slow drag", () => {
    expect(shouldDismissCard(80, 1600, HEIGHT)).toBe(true);
    expect(shouldDismissCard(450, 0, HEIGHT)).toBe(true);
  });

  it("stays when the finger is already heading back up", () => {
    expect(shouldDismissCard(500, -400, HEIGHT)).toBe(false);
  });

  it("never stretches past its limit", () => {
    expect(rubberBand(0, 120)).toBe(0);
    expect(rubberBand(100, 120)).toBeLessThan(100);
    expect(rubberBand(100_000, 120)).toBeLessThan(120);
  });
});
