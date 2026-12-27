import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_FIELD_MAX_LENGTH,
  CAMPAIGN_FORMATS,
  CAMPAIGN_RENDER_IMAGE_MAX_BYTES,
  CAMPAIGN_RENDER_JOB_MAX_BYTES,
  campaignOutputFormat,
  campaignRenderJobSchema,
  campaignRenderRequestSchema,
} from "./campaign-render";

// #1420: the six presets of the issue and the link preview, with room left inside the safe zone.
describe("CAMPAIGN_FORMATS", () => {
  it("lists the campaign presets with their sizes", () => {
    const sizes = Object.fromEntries(
      Object.entries(CAMPAIGN_FORMATS).map(([id, { width, height }]) => [id, `${width}x${height}`]),
    );
    expect(sizes).toEqual({
      "instagram-post": "1080x1350",
      square: "1080x1080",
      story: "1080x1920",
      "x-landscape": "1600x900",
      screen: "1920x1080",
      "screen-vertical": "1080x1920",
      "link-preview": "1200x627",
    });
  });

  it("leaves at least half of each side inside the safe zone", () => {
    for (const { width, height, safe } of Object.values(CAMPAIGN_FORMATS)) {
      expect(width - safe.left - safe.right).toBeGreaterThan(width / 2);
      expect(height - safe.top - safe.bottom).toBeGreaterThan(height / 2);
    }
  });
});

describe("campaignOutputFormat", () => {
  const { "link-preview": linkPreview, story } = CAMPAIGN_FORMATS;

  it("gives a video even sides and leaves a still as it is", () => {
    expect(campaignOutputFormat(linkPreview, "png")).toEqual(linkPreview);
    expect(campaignOutputFormat(linkPreview, "mp4")).toEqual({ ...linkPreview, height: 628 });
    expect(campaignOutputFormat(story, "mp4")).toEqual(story);
  });
});

describe("campaignRenderRequestSchema", () => {
  const request = {
    template: "sample",
    format: "story",
    locale: "gl",
    output: "mp4",
    fields: { title: "HackUDC 2027" },
  };

  it("accepts a request and defaults the fields to none", () => {
    expect(campaignRenderRequestSchema.parse(request)).toEqual(request);
    const { fields: _, ...withoutFields } = request;
    expect(campaignRenderRequestSchema.parse(withoutFields).fields).toEqual({});
  });

  it.each([
    ["an unknown format", { format: "banner" }],
    ["an unsupported language", { locale: "fr" }],
    ["an unsupported output", { output: "gif" }],
    ["a template name with a path", { template: "../sample" }],
    ["a field name that is not an identifier", { fields: { "title-x": "a" } }],
    ["a field over the limit", { fields: { title: "a".repeat(CAMPAIGN_FIELD_MAX_LENGTH + 1) } }],
  ])("rejects %s", (_, change) => {
    expect(campaignRenderRequestSchema.safeParse({ ...request, ...change }).success).toBe(false);
  });
});

// #1420: what the render worker takes in one request.
describe("campaignRenderJobSchema", () => {
  const request = {
    template: "sample",
    format: "square",
    locale: "es",
    output: "png",
    fields: { title: "Hola" },
  };
  const image = "A".repeat((CAMPAIGN_RENDER_IMAGE_MAX_BYTES / 3) * 4);
  const named = (names: string[]) => Object.fromEntries(names.map((name) => [name, image]));
  const letters = (last: string) => [..."abcdefghijklm"].filter((letter) => letter <= last);
  const accepts = (job: unknown) => campaignRenderJobSchema.safeParse(job).success;

  it("needs no images", () => {
    expect(campaignRenderJobSchema.parse({ request }).images).toEqual({});
  });

  it("fits its largest valid job, twelve images, in the body the worker reads", () => {
    const images = named(letters("l"));
    expect(accepts({ request, images })).toBe(true);
    expect(JSON.stringify({ request, images }).length).toBeLessThan(CAMPAIGN_RENDER_JOB_MAX_BYTES);
  });

  it("refuses one image too many, a larger one, a name that is a path and unknown keys", () => {
    expect(accepts({ request, images: named(letters("m")) })).toBe(false);
    expect(accepts({ request, images: { logo: `${image}AAAA` } })).toBe(false);
    expect(accepts({ request, images: { "../logo": "AAAA" } })).toBe(false);
    expect(accepts({ request, outPath: "/tmp/x.png" })).toBe(false);
  });
});
