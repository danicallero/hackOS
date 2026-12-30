import { campaignDesignSchema, starterDesign } from "@hackos/shared/campaign-design";
import { describe, expect, it } from "vitest";
import {
  addLayer,
  artRatio,
  changeArt,
  changeBackground,
  type DesignWork,
  duplicateLayer,
  orderLayers,
  patchLayer,
  placeLayer,
  removeLayer,
  resetPlacement,
  sameDesign,
} from "./design-edit";

const work: DesignWork = {
  design: starterDesign(["logos.horizontal-navy"]),
  content: {
    es: { fields: { text1: "Hola" }, images: {} },
    en: { fields: { text1: "Hello" }, images: {} },
  },
};
const box = { left: 10, top: 20, width: 300, height: 100 };
const layer = ({ design }: DesignWork, id: string) => design.layers.find((one) => one.id === id);
const ids = ({ design }: DesignWork) => design.layers.map(({ id }) => id);
const valid = ({ design }: DesignWork) => campaignDesignSchema.safeParse(design).success;

describe("editing a design (H55, #1420)", () => {
  it("adds each kind of layer on top, ready to be saved", () => {
    let now = work;
    for (const kind of ["text", "image", "brand", "shape"] as const) {
      const added = addLayer(now, kind);
      now = added.work;
      expect(ids(now).at(-1)).toBe(added.id);
      expect(valid(now)).toBe(true);
    }
    expect(ids(now)).toEqual([...ids(work), "text2", "image1", "brand3", "shape1"]);
  });

  it("moves the layer in the format of the design and only its place in another", () => {
    const own = placeLayer(work, "instagram-post", "text1", { box });
    expect(layer(own, "text1")?.box).toEqual(box);
    expect(own.design.placements).toEqual({});
    const other = placeLayer(work, "story", "text1", { box });
    expect(layer(other, "text1")).toEqual(layer(work, "text1"));
    expect(other.design.placements.story?.text1).toMatchObject({ box, size: expect.any(Number) });
    expect(placeLayer(other, "story", "text1", { size: 60 }).design.placements).toEqual({
      story: { text1: { box, size: 60 } },
    });
    expect(valid(other)).toBe(true);
    expect(resetPlacement(other, "story", "text1").design).toEqual(work.design);
  });

  it("keeps a box where the API takes it", () => {
    const far = { left: -9000, top: 9000, width: 9000, height: 100.4 };
    expect(layer(placeLayer(work, "instagram-post", "text1", { box: far }), "text1")?.box).toEqual({
      ...{ left: -4000, top: 4000, width: 4000, height: 100 },
    });
  });

  it("removes a layer with its texts and its places", () => {
    const gone = removeLayer(placeLayer(work, "story", "text1", { box }), "text1");
    expect(ids(gone)).toEqual(["brand1", "brand2"]);
    expect(gone.content.es?.fields).toEqual({});
    expect(gone.content.en?.fields).toEqual({});
    expect(gone.design.placements).toEqual({});
    expect(valid(gone)).toBe(true);
  });

  it("duplicates a layer above it, with its texts and places, and unlocked", () => {
    const locked = patchLayer(placeLayer(work, "story", "text1", { box }), "text1", {
      lock: "all",
    });
    const { work: copied, id } = duplicateLayer(locked, "text1");
    expect(id).toBe("text2");
    expect(ids(copied)).toEqual(["brand1", "text1", "text2", "brand2"]);
    expect(layer(copied, "text2")).toMatchObject({ lock: "none", box: { left: 120, top: 120 } });
    expect(copied.content.en?.fields).toEqual({ text1: "Hello", text2: "Hello" });
    expect(copied.design.placements.story?.text2?.box).toMatchObject({ left: 50, top: 60 });
    expect(valid(copied)).toBe(true);
  });

  it("orders the layers from back to front", () => {
    expect(ids(orderLayers(work, ["text1", "brand2", "brand1"]))).toEqual([
      ...["text1", "brand2", "brand1"],
    ]);
  });

  it("keeps the proportions of a drawing that takes the place of another", () => {
    const brand = layer(work, "brand1");
    if (brand?.kind !== "brand") throw new Error("The starter has a drawing");
    const changed = layer(changeArt(work, brand, "characters.emilia"), "brand1");
    expect(changed).toMatchObject({ art: "characters.emilia" });
    const { width = 0, height = 1 } = changed?.box ?? {};
    expect(width / height).toBeCloseTo(artRatio("characters.emilia") as number, 2);
    expect(height).toBe(brand.box.height);
    expect(artRatio("illustrations.gallery1")).toBeNull();
  });

  it("turns what is right on the background with it, and nothing else", () => {
    const { work: withCard } = addLayer(work, "shape");
    const onCard = addLayer(withCard, "text").work;
    const box2 = layer(onCard, "shape1")?.box ?? box;
    const now = placeLayer(onCard, "instagram-post", "text2", { box: box2 });
    const night = changeBackground(now, "night", ["logos.horizontal-cream"]);
    expect(layer(night, "text1")).toMatchObject({ color: "light" });
    expect(layer(night, "text2")).toMatchObject({ color: "dark" });
    expect(layer(night, "brand1")).toMatchObject({ tone: "dark", art: "flat.hello" });
    expect(layer(night, "brand2")).toMatchObject({ art: "logos.horizontal-cream" });
    const back = changeBackground(night, "sky", ["logos.horizontal-navy"]);
    expect(back.design).toEqual(now.design);
    const without = changeBackground(now, "night", []);
    expect(layer(without, "brand2")).toMatchObject({ art: "logos.horizontal-navy" });
  });

  it("does not take another order of the names for a change", () => {
    const { layers, ...rest } = work.design;
    const reordered = {
      layers: layers.map((one) => Object.fromEntries(Object.entries(one).reverse())),
      ...rest,
    };
    expect(sameDesign(work.design, reordered as unknown as typeof work.design)).toBe(true);
    expect(sameDesign(work.design, patchLayer(work, "text1", { size: 90 }).design)).toBe(false);
  });
});
