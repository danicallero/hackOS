import { describe, expect, it } from "vitest";
import {
  BRAND_FONTS,
  BRAND_PLACES,
  BRAND_TITLE_FONT,
  brandFilesByPlace,
  brandFontUsed,
  brandPlace,
  brandPlaceOfFile,
  brandShapeProblem,
} from "./brand";

describe("brand slots (#2138)", () => {
  it("finds the slot of a file by its name", () => {
    const slotOf = (name: string) => brandPlaceOfFile(name)?.key ?? null;
    expect(slotOf("hackudc-2027-horizontal-navy.svg")).toBe("logos.horizontal-navy");
    expect(slotOf("Emilia Wave.PNG")).toBe("characters.emiliaWave");
    expect(slotOf("organizer_cream.svg")).toBe("organizer.logoCream");
    expect(slotOf("Text Bold.ttf")).toBe("fonts.textBold");
    expect(slotOf("registration-qr.svg")).toBeNull();
    expect(slotOf("gallery-10.svg")).toBeNull();
  });

  it("leaves out what is not of the brand, and does not choose between two files", () => {
    const files = ["/brand/logos/crab.png", "/brand/crab.txt", "/brand/notes.svg"];
    expect(brandFilesByPlace(files)).toEqual({ "characters.crab": "/brand/logos/crab.png" });
    expect(() => brandFilesByPlace([...files, "/brand/crab-2.svg"])).toThrow(
      "both for characters.crab",
    );
  });

  it("gives every slot a file name of its own", () => {
    for (const place of BRAND_PLACES) {
      expect(brandPlaceOfFile(`${place.fileName}.svg`)).toBe(place);
      expect(brandPlace(place.key)).toBe(place);
    }
  });

  it("takes the nearest weight for a text font the brand lacks, and none for the title", () => {
    const usedWith = (...uploaded: string[]) =>
      BRAND_FONTS.map((font) => brandFontUsed(font, (key) => uploaded.includes(key))?.name ?? null);
    expect(BRAND_TITLE_FONT.name).toBe("title");
    expect(usedWith()).toEqual([null, null, null, null, null, null]);
    expect(usedWith("fonts.title")).toEqual(["title", null, null, null, null, null]);
    expect(usedWith("fonts.textRegular", "fonts.textBold")).toEqual([
      ...[null, "textRegular", "textBold", "textBold", "textBold", "textBold"],
    ]);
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
