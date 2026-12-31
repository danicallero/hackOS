import {
  type CampaignDesign,
  campaignDesignInputs,
  campaignDesignSchema,
  campaignDesignSlots,
  DESIGN_ART,
  DESIGN_MAX_IMAGES,
  type DesignBox,
  type DesignLayer,
  designPlacements,
  emptyDesign,
  nextLayerId,
  starterDesign,
} from "@hackos/shared/campaign-design";
import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  CAMPAIGN_RENDER_MAX_IMAGES,
} from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";

const box = (left: number, top: number, width: number, height: number): DesignBox => ({
  ...{ left, top, width, height },
});
const text = (id: string, at: DesignBox, changes: object = {}): DesignLayer => ({
  ...{ kind: "text", id, box: at, opacity: 100, lock: "none", hidden: false },
  ...{ font: "heading", weight: 700, size: 100, align: "center", verticalAlign: "middle" },
  ...{ color: "dark", ...changes },
});
const shape = (id: string, at: DesignBox, changes: object = {}): DesignLayer => ({
  ...{ kind: "shape", id, box: at, opacity: 100, lock: "none", hidden: false },
  ...{ shape: "rectangle", color: "light", radius: 0, ...changes },
});
const image = (id: string, changes: object = {}): DesignLayer => ({
  ...{ kind: "image", id, box: box(100, 100, 200, 200), opacity: 100, lock: "none" },
  ...{ hidden: false, fit: "cover", radius: 0, ...changes },
});
const brand = (id: string, art: string, changes: object = {}): DesignLayer => ({
  ...{ kind: "brand", id, box: box(100, 100, 200, 200), opacity: 100, lock: "none" },
  ...{ hidden: false, art, tone: "sky", outline: false, ...changes },
});
const design = (layers: DesignLayer[], changes: Partial<CampaignDesign> = {}): CampaignDesign => ({
  ...emptyDesign("square"),
  layers,
  ...changes,
});
const problems = (value: unknown) =>
  campaignDesignSchema.safeParse(value).error?.issues.map(({ message }) => message) ?? [];
const others = CAMPAIGN_FORMAT_IDS.filter((id) => id !== "square");

// #1420, H55
describe("a design", () => {
  it("fills in what a layer leaves out", () => {
    const {
      opacity: _o,
      lock: _l,
      hidden: _h,
      radius: _r,
      ...bare
    } = shape("shape1", box(0, 0, 100, 100)) as Extract<DesignLayer, { kind: "shape" }>;
    const parsed = campaignDesignSchema.parse({
      format: "square",
      background: "night",
      layers: [bare],
    });
    expect(parsed.layers[0]).toEqual(shape("shape1", box(0, 0, 100, 100)));
    expect(parsed.placements).toEqual({});
  });

  it("refuses repeated ids, an id of another kind and a drawing that does not exist", () => {
    const one = text("text1", box(0, 0, 100, 100));
    expect(problems(design([one, one]))).toEqual(["Must not repeat an id"]);
    expect(problems(design([{ ...one, id: "shape1" }]))).toHaveLength(1);
    expect(problems(design([{ ...one, id: "constructor" }]))).toHaveLength(1);
    expect(problems(design([brand("brand1", "flat.nobody")]))).toHaveLength(1);
  });

  it("takes as many images as a render does", () => {
    expect(DESIGN_MAX_IMAGES).toBe(CAMPAIGN_RENDER_MAX_IMAGES);
    const images = Array.from({ length: DESIGN_MAX_IMAGES + 1 }, (_, i) => image(`image${i + 1}`));
    expect(problems(design(images.slice(1)))).toEqual([]);
    expect(problems(design(images))).toEqual(["Must not have more than 12 images"]);
  });

  it("refuses a place in its own format or for a layer it does not have", () => {
    const layers = [text("text1", box(0, 0, 100, 100))];
    const place = { box: box(0, 0, 50, 50) };
    expect(problems(design(layers, { placements: { story: { text1: place } } }))).toEqual([]);
    expect(problems(design(layers, { placements: { square: { text1: place } } }))).toHaveLength(1);
    expect(problems(design(layers, { placements: { story: { text2: place } } }))).toEqual([
      "Has no layer text2",
    ]);
  });

  it("gives the first free id of each kind", () => {
    const layers = [text("text1", box(0, 0, 9, 9)), text("text3", box(0, 0, 9, 9))];
    expect(nextLayerId({ layers }, "text")).toBe("text2");
    expect(nextLayerId({ layers }, "image")).toBe("image1");
  });

  it("needs what its visible texts and images say, and nothing in a draft", () => {
    const own = design([
      text("text1", box(0, 0, 9, 9)),
      text("text2", box(0, 0, 9, 9), { hidden: true }),
      image("image1"),
    ]);
    expect(campaignDesignInputs(own, false)).toEqual({
      ...{ requiredFields: ["text1"], optionalFields: ["text2"] },
      ...{ requiredImages: ["image1"], optionalImages: [] },
    });
    expect(campaignDesignInputs(own, true)).toEqual({
      ...{ requiredFields: [], optionalFields: ["text1", "text2"] },
      ...{ requiredImages: [], optionalImages: ["image1"] },
    });
  });

  it("asks the edition only for the drawings that are seen", () => {
    const own = design([
      brand("brand1", "logos.horizontal-navy"),
      brand("brand2", "logos.horizontal-navy"),
      brand("brand3", "characters.crab", { hidden: true }),
      brand("brand4", "flat.newYear"),
    ]);
    expect(campaignDesignSlots(own)).toEqual(["logos.horizontal-navy"]);
    expect(DESIGN_ART).toContain("flat.newYear");
    expect(DESIGN_ART.some((art) => art.includes("emiliaBeacon"))).toBe(false);
  });
});

describe("the places of its layers", () => {
  const boxesIn = (own: CampaignDesign, format: (typeof CAMPAIGN_FORMAT_IDS)[number]) => {
    const placements = designPlacements(own, format);
    return own.layers.map(({ id }) => placements.get(id)?.box as DesignBox);
  };

  it("are the ones of the layers in the format of the design", () => {
    const own = design([text("text1", box(123, 45, 600, 77))]);
    expect(designPlacements(own, "square").get("text1")).toEqual({
      ...{ box: box(123, 45, 600, 77), size: 100, isOwn: true },
    });
  });

  it.each(others)("stay apart and inside the safe zone in %s", (format) => {
    const own = design([
      text("text1", box(80, 80, 920, 200)),
      shape("shape1", box(80, 300, 440, 440)),
      image("image1", { box: box(540, 300, 460, 440) }),
      text("text2", box(80, 760, 920, 240)),
    ]);
    const { width, height, safe } = CAMPAIGN_FORMATS[format];
    const boxes = boxesIn(own, format);
    for (const [index, one] of boxes.entries()) {
      expect(one.left).toBeGreaterThanOrEqual(safe.left - 1);
      expect(one.top).toBeGreaterThanOrEqual(safe.top - 1);
      expect(one.left + one.width).toBeLessThanOrEqual(width - safe.right + 1);
      expect(one.top + one.height).toBeLessThanOrEqual(height - safe.bottom + 1);
      for (const other of boxes.slice(index + 1)) {
        const apart =
          one.left + one.width <= other.left + 1 ||
          other.left + other.width <= one.left + 1 ||
          one.top + one.height <= other.top + 1 ||
          other.top + other.height <= one.top + 1;
        expect(apart).toBe(true);
      }
    }
  });

  it.each(others)("go on reaching the edges they reached in %s", (format) => {
    const own = design([
      shape("shape1", box(0, 0, 1080, 1080)),
      shape("shape2", box(-20, 880, 1120, 220)),
      image("image1", { box: box(800, -30, 300, 300) }),
    ]);
    const { width, height } = CAMPAIGN_FORMATS[format];
    const [background, band, corner] = boxesIn(own, format) as [DesignBox, DesignBox, DesignBox];
    expect(background).toEqual(box(0, 0, width, height));
    expect(band.left).toBeLessThanOrEqual(0);
    expect(band.left + band.width).toBeGreaterThanOrEqual(width);
    expect(band.top + band.height).toBeGreaterThanOrEqual(height);
    expect(corner.left + corner.width).toBeGreaterThanOrEqual(width);
    expect(corner.top).toBeLessThanOrEqual(0);
  });

  it.each(others)("keep a text on its card in %s", (format) => {
    const own = design([
      shape("shape1", box(0, 0, 1080, 1080)),
      shape("shape2", box(100, 600, 500, 300)),
      text("text1", box(120, 620, 460, 100)),
    ]);
    const [, card, words] = boxesIn(own, format) as [DesignBox, DesignBox, DesignBox];
    expect(words.left).toBeGreaterThanOrEqual(card.left);
    expect(words.top).toBeGreaterThanOrEqual(card.top);
    expect(words.left + words.width).toBeLessThanOrEqual(card.left + card.width + 1);
    expect(words.top + words.height).toBeLessThanOrEqual(card.top + card.height + 1);
  });

  it("are the ones somebody chose for a format, and only there", () => {
    const own = design([text("text1", box(80, 80, 920, 200))], {
      placements: { story: { text1: { box: box(1, 2, 300, 400), size: 44 } } },
    });
    expect(designPlacements(own, "story").get("text1")).toEqual({
      ...{ box: box(1, 2, 300, 400), size: 44, isOwn: true },
    });
    expect(designPlacements(own, "screen").get("text1")?.isOwn).toBe(false);
  });

  it("never make a text too small to read", () => {
    const own = design([text("text1", box(80, 80, 920, 200), { size: 22 })]);
    expect(designPlacements(own, "link-preview").get("text1")?.size).toBe(20);
  });
});

describe("a layer on a margin (H55, #1420)", () => {
  const between = design([
    text("text1", box(80, 80, 920, 200)),
    brand("brand1", "logos.horizontal-navy", { box: box(82, 900, 300, 100) }),
    brand("brand2", "flat.hello", { box: box(80, 300, 920, 500) }),
  ]);

  it("stays on it in every format, and a text between both still fills them", () => {
    for (const id of others) {
      const { width, height, safe } = CAMPAIGN_FORMATS[id];
      const placed = designPlacements(between, id);
      const headline = placed.get("text1")?.box as DesignBox;
      expect(headline.left).toBe(safe.left);
      expect(headline.top).toBe(safe.top);
      expect(headline.left + headline.width).toBe(width - safe.right);
      const logo = placed.get("brand1")?.box as DesignBox;
      expect(logo.left).toBe(safe.left);
      expect(logo.top + logo.height).toBe(height - safe.bottom);
    }
  });

  it("is in the middle when it is a drawing between both, which does not stretch", () => {
    const drawing = designPlacements(between, "screen").get("brand2")?.box as DesignBox;
    expect(drawing.left + drawing.width / 2).toBeCloseTo(960, 0);
    expect(drawing.width / drawing.height).toBeCloseTo(920 / 500, 1);
  });
});

describe("what a piece somebody lays out starts with (H55, #1420)", () => {
  it("is a flat ground, a headline, one drawing and the logo the edition has", () => {
    const { layers, ...rest } = starterDesign(["logos.horizontal-navy"]);
    expect(rest).toEqual({ format: "instagram-post", background: "sky", placements: {} });
    expect(layers.map(({ id }) => id)).toEqual(["brand1", "text1", "brand2"]);
    expect(campaignDesignSchema.parse({ ...rest, layers })).toEqual({ ...rest, layers });
  });

  it("leaves out a logo the edition does not have, which could not be drawn", () => {
    expect(campaignDesignSlots(starterDesign([]))).toEqual([]);
  });
});
