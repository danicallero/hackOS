import { bookCrease, bookPageInsets, sameRegion } from "@/theme/fold-region";

describe("sameRegion", () => {
  it("treats equal rectangles as unchanged so an event does not rerender", () => {
    const fold = { x: 0, y: 420, width: 466, height: 40 };
    expect(sameRegion(fold, { ...fold })).toBe(true);
    expect(sameRegion(null, null)).toBe(true);
  });

  it("reports a pose change, including a fold appearing or disappearing", () => {
    const fold = { x: 0, y: 420, width: 466, height: 40 };
    expect(sameRegion(fold, { ...fold, y: 430 })).toBe(false);
    expect(sameRegion(fold, null)).toBe(false);
    expect(sameRegion(null, fold)).toBe(false);
  });
});

describe("bookCrease", () => {
  it("reports a fold running top to bottom and ignores a horizontal one", () => {
    expect(bookCrease({ x: 470, y: 0, width: 12, height: 669 })).toEqual({ x: 470, width: 12 });
    expect(bookCrease({ x: 0, y: 420, width: 466, height: 40 })).toBeNull();
    expect(bookCrease(null)).toBeNull();
  });
});

describe("bookPageInsets", () => {
  const crease = { x: 470, width: 12 };

  it("passes the side insets through without a crease", () => {
    expect(bookPageInsets(952, null, { left: 0, right: 64 })).toEqual({ left: 0, right: 64 });
  });

  it("keeps a surface on the page with more room once the side column is taken out", () => {
    // The right page loses 64pt to the system column, so the leading page wins.
    expect(bookPageInsets(952, crease, { left: 0, right: 64 })).toEqual({ left: 0, right: 482 });
    // Column on the leading edge: the trailing page is the roomier one.
    expect(bookPageInsets(952, crease, { left: 64, right: 0 })).toEqual({ left: 482, right: 0 });
  });

  it("never lets the surface cross the hinge", () => {
    const { left, right } = bookPageInsets(952, crease, { left: 0, right: 64 });
    const surface = { from: left, to: 952 - right };
    expect(surface.to <= crease.x || surface.from >= crease.x + crease.width).toBe(true);
  });
});
