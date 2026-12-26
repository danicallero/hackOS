import { activityColors, backdropStops } from "@/components/activity-hero";
import { PROJECT_MESH_STRENGTH, projectMeshType, toneSurface } from "@/components/project-ui";
import { BLACK, over, ratio, rgb, WHITE } from "./contrast";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

describe("project page text over its wash (H19, H21)", () => {
  for (const tone of ["warning", "success", "gold"] as const) {
    for (const dark of [false, true]) {
      const type = projectMeshType(tone);
      const page = dark ? BLACK : WHITE;
      const label = dark ? WHITE : BLACK;
      it(`labels hold 4.5:1 on the ${type} wash and its hero mesh, ${dark ? "dark" : "light"}`, () => {
        for (const stop of backdropStops(type, dark)) {
          const ground = over(page, rgb(stop), PROJECT_MESH_STRENGTH);
          expect(ratio(label, ground)).toBeGreaterThanOrEqual(4.5);
          for (const hue of activityColors(type)) {
            const peak = over(ground, rgb(hue), (dark ? 0.5 : 0.62) * 0.6 * PROJECT_MESH_STRENGTH);
            expect(ratio(label, peak)).toBeGreaterThanOrEqual(4.5);
          }
        }
      });
    }
  }
});

describe("project state capsules (H19)", () => {
  it("the closed-editing capsule reads in the full label colour", () => {
    expect(toneSurface("neutral").ink).toBe(require("@/theme").colors.label);
  });
});
