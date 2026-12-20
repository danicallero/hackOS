import { describe, expect, it } from "vitest";
import { timeAxis, timeWindows } from "./time-grid";

const h = (hour: number) => hour * 60;

describe("timeWindows (T7)", () => {
  it("keeps an hour of air around what is drawn", () => {
    expect(timeWindows([{ start: h(10), end: h(11) }])).toEqual([{ from: h(9), to: h(12) }]);
  });

  it("folds a long empty stretch and keeps a short one", () => {
    const spans = [
      { start: h(1), end: h(2) },
      { start: h(10), end: h(11) },
      { start: h(13), end: h(14) },
    ];
    expect(timeWindows(spans)).toEqual([
      { from: h(0), to: h(3) },
      { from: h(9), to: h(15) },
    ]);
  });

  it("falls back to the daytime with nothing to draw", () => {
    expect(timeWindows([])).toEqual([{ from: h(8), to: h(20) }]);
  });
});

describe("timeAxis (T7)", () => {
  const axis = timeAxis(
    [
      { from: h(0), to: h(3) },
      { from: h(9), to: h(15) },
    ],
    60,
  );

  it("puts a folded stretch in one thin band", () => {
    expect(axis.gaps).toEqual([{ from: h(3), to: h(9), offset: 180 }]);
    expect(axis.offset(h(9))).toBe(180 + 28);
    expect(axis.size).toBe(180 + 28 + 360);
  });

  it("reads a minute back from an offset, the band reading as its start", () => {
    expect(axis.minuteAt(axis.offset(h(10) + 30))).toBe(h(10) + 30);
    expect(axis.minuteAt(190)).toBe(h(3));
  });
});
