import { Settings } from "react-native";
import { timeColumnWidth } from "@/lib/time-column";
import { type } from "@/theme";

const clock = (hours: 12 | 24) =>
  jest
    .spyOn(Settings, "get")
    .mockImplementation((key: string) =>
      key === `AppleICUForce${hours}HourTime` ? true : undefined,
    );

/** Measured with CoreText in SF Pro, tabular figures: "12:30 AM" and "22:00". */
const WIDEST = [
  { name: "footnote bold", size: type.footnote.fontSize, twelve: 63.5, twentyFour: 39.1 },
  { name: "subhead semibold", size: type.subhead.fontSize, twelve: 70.5, twentyFour: 43.1 },
];

describe("time column (H48, H55, #2002)", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(WIDEST)("fits the widest $name time at every text size", (label) => {
    for (const scale of [0.823, 1, 1.353, 3.571]) {
      clock(12);
      expect(timeColumnWidth(label.size, scale)).toBeGreaterThan(label.twelve * scale);
      jest.restoreAllMocks();
      clock(24);
      expect(timeColumnWidth(label.size, scale)).toBeGreaterThan(label.twentyFour * scale);
      jest.restoreAllMocks();
    }
  });

  it("reserves the 12-hour width while the phone's clock is unknown", () => {
    jest.spyOn(Settings, "get").mockReturnValue(undefined);
    const unknown = timeColumnWidth(13, 1);
    jest.restoreAllMocks();
    clock(12);
    expect(unknown).toBe(timeColumnWidth(13, 1));
  });

  it("keeps a screen's minimum", () => {
    clock(24);
    expect(timeColumnWidth(13, 1, 54)).toBe(54);
  });
});
