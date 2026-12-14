import { activityColors, backdropStops } from "@/components/activity-hero";
import { PROJECT_MESH_STRENGTH, projectMeshType, TONE_SURFACE } from "@/components/project-ui";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

function channels(color: string) {
  return (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
}
function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: number[], b: number[]) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function over(ground: number[], hue: number[], alpha: number) {
  return ground.map((value, index) => Math.round(value * (1 - alpha) + hue[index] * alpha));
}

describe("project page text over its wash (H19, H21)", () => {
  for (const tone of ["warning", "success"] as const) {
    for (const dark of [false, true]) {
      const type = projectMeshType(tone);
      const page = dark ? [0, 0, 0] : [255, 255, 255];
      const label = dark ? [255, 255, 255] : [0, 0, 0];
      it(`labels hold 4.5:1 on the ${type} wash and its hero mesh, ${dark ? "dark" : "light"}`, () => {
        for (const stop of backdropStops(type, dark)) {
          const ground = over(page, channels(stop), PROJECT_MESH_STRENGTH);
          expect(ratio(label, ground)).toBeGreaterThanOrEqual(4.5);
          for (const hue of activityColors(type)) {
            const peak = over(
              ground,
              channels(hue),
              (dark ? 0.5 : 0.62) * 0.6 * PROJECT_MESH_STRENGTH,
            );
            expect(ratio(label, peak)).toBeGreaterThanOrEqual(4.5);
          }
        }
      });
    }
  }
});

describe("project state capsules (H19)", () => {
  it("the closed-editing capsule reads in the full label colour", () => {
    expect(TONE_SURFACE.neutral.ink).toBe(require("@/theme").colors.label);
  });
});
