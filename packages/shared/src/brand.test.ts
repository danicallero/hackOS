import { describe, expect, it } from "vitest";
import { BRAND_SLOTS, brandShapeProblem, brandSlot, brandSlotOfFile } from "./brand";

describe("brand slots (#2138)", () => {
  it("finds the slot of a file by its name", () => {
    const slotOf = (name: string) => brandSlotOfFile(name)?.key ?? null;
    expect(slotOf("hackudc-2027-horizontal-navy.svg")).toBe("logos.horizontal-navy");
    expect(slotOf("Emilia Wave.PNG")).toBe("characters.emiliaWave");
    expect(slotOf("emilia_beacon_9.png")).toBe("characters.emiliaBeacon9");
    expect(slotOf("mlh-trust-badge-2027.svg")).toBe("partners.mlh");
    expect(slotOf("registration-qr.svg")).toBeNull();
    expect(slotOf("gallery-10.svg")).toBeNull();
  });

  it("gives every slot a file name of its own", () => {
    for (const slot of BRAND_SLOTS) {
      expect(brandSlotOfFile(`${slot.fileName}.svg`)).toBe(slot);
      expect(brandSlot(slot.key)).toBe(slot);
    }
  });

  it("measures a drawing against its slot", () => {
    const slot = { width: 200, height: 100 };
    const png = (width: number, height: number) =>
      brandShapeProblem(slot, { mimeType: "image/png", width, height });
    expect([png(200, 100), png(401, 200), png(199, 100)]).toEqual([null, null, null]);
    expect([png(200, 110), png(100, 50)]).toEqual(["proportions", "too_small"]);
    expect(
      brandShapeProblem(slot, { mimeType: "image/svg+xml", width: 20, height: 10 }),
    ).toBeNull();
  });
});
