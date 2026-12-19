import { barTitleInsets } from "@/components/floating-title";

describe("bar title insets (H55)", () => {
  const column = { left: 0, right: 64 };

  it("starts at the band beside a column that holds the back item", () => {
    expect(barTitleInsets(72, column, true)).toEqual({ left: 16, right: 136 });
  });

  it("keeps the back circle's corner when the screen draws its own", () => {
    expect(barTitleInsets(16, { left: 0, right: 0 }, false)).toEqual({ left: 84, right: 16 });
  });
});
