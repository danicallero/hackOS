import { EMILIA_ART } from "@hackos/shared/mascot-art";
import { MASCOT_MOTION } from "@hackos/shared/mascot-motion";
import * as Reanimated from "react-native-reanimated";
import { EmptyArt } from "@/components/empty-art";
import { partMotion, partProps } from "@/components/mascot-part";
import { renderMobile } from "./render";

jest.mock("@/lib/brand-artwork", () => ({
  BRAND_ARTWORK: { emptyArt: jest.requireActual("@hackos/shared/mascot-art").EMILIA_ART },
}));

const mockPart = jest.fn();
jest.mock("@/components/mascot-part", () => {
  const actual = jest.requireActual("@/components/mascot-part");
  return {
    ...actual,
    MascotPart: (props: object) => {
      mockPart();
      return <actual.MascotPart {...props} />;
    },
  };
});

const STILL = [1, 0, 0, 1, 0, 0];
const near = (matrix: number[]) => matrix.map((value) => Math.round(value * 1000) / 1000 + 0);

describe("the drawings move (H38, H55)", () => {
  it("draws every part at rest once its motion is over, and before it starts", () => {
    for (const motion of Object.values(MASCOT_MOTION)) {
      if (motion.turns === Number.POSITIVE_INFINITY) continue;
      expect(near(partProps(motion, motion.duration * motion.turns).matrix)).toEqual(STILL);
      expect(near(partProps(motion, -1).matrix)).toEqual(STILL);
    }
  });

  it("leaves what only appears while moving unseen before and after", () => {
    for (const motion of Object.values(MASCOT_MOTION).filter((one) => one.hidden)) {
      expect(partProps(motion, -1).opacity).toBe(0);
      expect(partProps(motion, motion.duration * motion.turns).opacity).toBe(0);
    }
  });

  it("turns around the part's own joint", () => {
    const wave = MASCOT_MOTION["turn-wave"];
    const [x, y] = wave.origin ?? [0, 0];
    const [a, b, c, d, e, f] = partProps(wave, wave.duration / 2).matrix;
    expect(Math.atan2(b, a) * (180 / Math.PI)).toBeCloseTo(-14);
    expect(a * x + c * y + e).toBeCloseTo(x);
    expect(b * x + d * y + f).toBeCloseTo(y);
  });

  it("adds up the swell and the tilt of the boat", () => {
    const [, b, , , , f] = partProps(MASCOT_MOTION.ship, 1000).matrix;
    expect(Math.asin(b) * (180 / Math.PI)).toBeCloseTo(6);
    expect(f).not.toBeCloseTo(0);
  });

  it("takes the motion of the most specific class, and none for the rest", () => {
    expect(partMotion("turn-hop turn-hop-second")).toBe(MASCOT_MOTION["turn-hop-second"]);
    expect(partMotion("eyes")).toBeUndefined();
    expect(partMotion(undefined)).toBeUndefined();
  });

  it("moves each marked part of a drawing, and none with Reduce Motion", async () => {
    const marked = EMILIA_ART.queueGetReady[0].match(/class="turn-/g)?.length;
    await renderMobile(<EmptyArt kind="queueGetReady" />);
    expect(mockPart).toHaveBeenCalledTimes(marked as number);
    mockPart.mockClear();
    const reduce = jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    await renderMobile(<EmptyArt kind="queueGetReady" />);
    expect(mockPart).not.toHaveBeenCalled();
    reduce.mockRestore();
  });
});
