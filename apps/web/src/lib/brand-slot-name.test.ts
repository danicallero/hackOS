import { BRAND_PLACES } from "@hackos/shared/brand";
import { describe, expect, it } from "vitest";
import { brandSlotName } from "./brand-slot-name";
import type { Translate } from "./i18n";

const t: Translate = (key, values = {}) => [key, ...Object.values(values)].join(" ");

describe("brandSlotName (#2138)", () => {
  it("names every slot, each in its own way", () => {
    const names = BRAND_PLACES.map((slot) => brandSlotName(slot, t));
    for (const name of names) expect(name).toMatch(/^brand[A-Z]/);
    expect(new Set(names).size).toBe(BRAND_PLACES.length);
  });
});
