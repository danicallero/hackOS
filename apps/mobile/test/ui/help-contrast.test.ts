import { activityColors, backdropStops } from "@/components/activity-hero";
import { cancelledHeroGradient } from "@/components/help-desk/surface";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

function channels(color: string) {
  return (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
}
function luminance([r, g, b]: number[]) {
  const [lr, lg, lb] = [r, g, b].map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}
function ratio(a: number[], b: number[]) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("request detail text over the page wash (H64)", () => {
  for (const type of ["talk", "games"]) {
    for (const dark of [false, true]) {
      it(`label stays readable on ${type} ${dark ? "dark" : "light"}`, () => {
        const label = dark ? [255, 255, 255] : [0, 0, 0];
        for (const stop of backdropStops(type, dark)) {
          const ground = channels(stop);
          expect(ratio(label, ground)).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});

describe("request status marks over the wash (H64)", () => {
  // The detail draws every state's symbol in the label colour: the semantic warning and success
  // hues do not hold 3:1 on the blue and green washes.
  const states = ["open", "claimed", "resolved", "cancelled"];
  const washes: [string, string][] = [
    ["live", "talk"],
    ["resolved", "games"],
  ];
  for (const state of states) {
    for (const [tone, type] of washes) {
      for (const dark of [false, true]) {
        it(`${state} mark reads on the ${tone} wash, ${dark ? "dark" : "light"}`, () => {
          const label = dark ? [255, 255, 255] : [0, 0, 0];
          for (const stop of backdropStops(type, dark)) {
            expect(ratio(label, channels(stop))).toBeGreaterThanOrEqual(3);
          }
        });
      }
    }
  }
});

describe("request detail text over the wash and its hero mesh (H64)", () => {
  // The hero overlays the page's strongest hues on the wash: label and the symbols that share its
  // colour must still hold 4.5:1 at the mesh's peak alpha (0.62 light, 0.5 dark, times the hero
  // opacity of 0.6 and the live strength of 0.75).
  function over(ground: number[], hue: number[], alpha: number) {
    return ground.map((value, index) => Math.round(value * (1 - alpha) + hue[index] * alpha));
  }
  for (const type of ["talk", "games"]) {
    for (const dark of [false, true]) {
      it(`label holds 4.5:1 under the ${type} mesh, ${dark ? "dark" : "light"}`, () => {
        const label = dark ? [255, 255, 255] : [0, 0, 0];
        const alpha = (dark ? 0.5 : 0.62) * 0.6 * 0.75;
        for (const hue of activityColors(type)) {
          for (const stop of backdropStops(type, dark)) {
            expect(ratio(label, over(channels(stop), channels(hue), alpha))).toBeGreaterThanOrEqual(
              4.5,
            );
          }
        }
      });
    }
  }
  it("keeps every detail text in the label colour: no tinted or secondary ink on the wash", () => {
    const source = require("node:fs").readFileSync(
      require("node:path").join(__dirname, "../../components/help-desk/request-screen.tsx"),
      "utf8",
    ) as string;
    expect(source).not.toMatch(/colors\.(secondaryLabel|warning|success)/);
  });
});

describe("the cancelled red wash (H64)", () => {
  // Mirrors `HelpBackdrop`'s red gradient and the hero's peak alpha over it.
  const RED = [214, 62, 72];
  function over(ground: number[], alpha: number) {
    return ground.map((value, index) => Math.round(value * (1 - alpha) + RED[index] * alpha));
  }
  for (const dark of [false, true]) {
    it(`label holds 4.5:1 on the red wash and hero, ${dark ? "dark" : "light"}`, () => {
      const label = dark ? [255, 255, 255] : [0, 0, 0];
      const ground = dark ? [0, 0, 0] : [255, 255, 255];
      for (const alpha of dark ? [0.3, 0.2, 0.1, 0.34 + 0.3] : [0.22, 0.14, 0.06, 0.3 + 0.22]) {
        expect(ratio(label, over(ground, alpha))).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe("the hero wash leaves no edge (H64)", () => {
  for (const dark of [false, true]) {
    it(`the red hero ends fully transparent, ${dark ? "dark" : "light"}`, () => {
      expect(cancelledHeroGradient(dark)).toMatch(/rgba\(214, 62, 72, 0\) 100%\)$/);
    });
  }
});
