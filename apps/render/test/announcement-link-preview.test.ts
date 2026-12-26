import { CAMPAIGN_FORMATS, campaignOutputFormat } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { Box } from "../src/blocks/art.js";
import { textWidth, wrappedLines } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { BrandStage } from "../src/brand/library.js";
import { announcementTemplate } from "../src/templates/announcement.js";
import {
  isLinkPreview,
  linkPreviewLayout,
  ribbonText,
} from "../src/templates/announcement-link-preview.js";

const format = CAMPAIGN_FORMATS["link-preview"];

const fields = {
  edition: "5th edition",
  headline: "Registration <is> open!",
  place: "Faculty of Computer Science (UDC)",
  dates: "26 - 28 February 2027",
  people: "500 Hackers",
  duration: "36 hours",
};

const limits = announcementTemplate.fieldMaxLength ?? {};
const wide = (name: string) => "W".repeat(limits[name] ?? 0);
const longest: Record<string, string> = {
  edition: wide("edition"),
  headline: `${"W".repeat(19)} ${"W".repeat(20)}`,
  place: wide("place"),
  dates: wide("dates"),
  people: wide("people"),
  duration: wide("duration"),
};

function compose(input: Record<string, string>, output: "png" | "mp4" = "png") {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", brandDir: "/brand" });
  const html = announcementTemplate.compose({
    formatId: "link-preview",
    format: campaignOutputFormat(format, output),
    locale: "en",
    fields: input,
    brand,
  });
  return { html, brand };
}

const right = (box: Box) => box.left + box.width;
const bottom = (box: Box) => box.top + box.height;
const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  right(box) <= right(area) + 0.5 &&
  bottom(box) <= bottom(area) + 0.5;
const overlap = (a: Box, b: Box) =>
  a.left < right(b) && b.left < right(a) && a.top < bottom(b) && b.top < bottom(a);

// #1420: the announcement as a link preview, a copy of the published share images.
describe("announcement in the link preview format", () => {
  it("is the only format wider than 16:9", () => {
    const wider = Object.entries(CAMPAIGN_FORMATS).filter(([, size]) => isLinkPreview(size));
    expect(wider.map(([id]) => id)).toEqual(["link-preview"]);
  });

  it.each([
    ["the published texts", fields],
    ["the longest and widest texts", longest],
    ["only a headline", { headline: "HackUDC" }],
  ])("keeps the blocks with words apart and in the safe zone with %s", (_, input) => {
    const { safe, logo, tag, headline, ribbon, badge } = linkPreviewLayout(format, input);
    const blocks = [logo, headline, ...(tag.width > 0 ? [tag] : []), ...(ribbon ? [ribbon] : [])];
    for (const [index, block] of blocks.entries()) {
      expect(inside(block, safe)).toBe(true);
      expect(overlap(block, badge)).toBe(false);
      for (const other of blocks.slice(index + 1)) expect(overlap(block, other)).toBe(false);
    }
  });

  it("holds the longest and widest texts inside their blocks", () => {
    const { tag, headline, ribbon, ribbonText: room } = linkPreviewLayout(format, longest);
    expect(textWidth("interBold", longest.edition ?? "", 0.01) * tag.size + 72).toBeLessThanOrEqual(
      tag.width,
    );
    const lines = wrappedLines("arvoBold", longest.headline ?? "", {
      size: headline.size,
      room: headline.width,
    });
    expect(lines * headline.size * 1.05).toBeLessThanOrEqual(headline.height);
    const { main, details } = ribbon!.text;
    expect(textWidth("interBold", main.text) * main.size).toBeLessThanOrEqual(room!.width);
    for (const row of details.rows) {
      expect(textWidth("interSemibold", row) * details.size).toBeLessThanOrEqual(room!.width);
    }
    expect(main.size * 1.15 + details.rows.length * details.size * 1.25).toBeLessThan(room!.height);
  });

  it("keeps the ribbon's words clear of the crab", () => {
    const { crab, ribbonText: room } = linkPreviewLayout(format, fields);
    expect(right(room!)).toBeLessThan(crab.left);
  });

  it("sets every word at about 12 px or more in a 500 px wide feed", () => {
    const { headline, tag, ribbon } = linkPreviewLayout(format, fields);
    const inFeed = (size: number) => (size * 500) / 1200;
    for (const size of [tag.size, ribbon!.text.main.size, ribbon!.text.details.size]) {
      expect(inFeed(size)).toBeGreaterThanOrEqual(11.6);
    }
    expect(inFeed(headline.size)).toBeGreaterThan(25);
  });

  it("splits the details into two rows only when one would be too small", () => {
    expect(ribbonText({ ...fields, place: "Facultad Informática (UDC)" })?.details.rows).toEqual([
      "Facultad Informática (UDC) · 500 Hackers · 36 hours",
    ]);
    expect(ribbonText(fields)?.details.rows).toEqual([
      "Faculty of Computer Science (UDC)",
      "500 Hackers · 36 hours",
    ]);
  });

  it("shows each fact it was given, whichever are missing", () => {
    expect(ribbonText({ place: "UDC", duration: "36 hours" })).toMatchObject({
      main: { text: "UDC" },
      details: { rows: ["36 hours"] },
    });
    expect(ribbonText({ people: "500 Hackers" })).toMatchObject({
      main: { text: "500 Hackers" },
      details: { rows: [] },
    });
    expect(ribbonText({})).toBeNull();
    const { html } = compose({ headline: "HackUDC" });
    expect(html).not.toContain('id="ribbon"');
    expect(html).not.toContain('id="edition"');
  });

  it("stands Emilia and the shrimp on the ribbon, under the headline", () => {
    for (const input of [fields, { ...fields, place: "UDC" }]) {
      const { emilia, shrimp, ribbon, headline } = linkPreviewLayout(format, input);
      for (const box of [emilia, shrimp]) {
        expect(Math.abs(bottom(box) - ribbon!.top)).toBeLessThan(10);
        expect(box.top).toBeGreaterThan(bottom(headline) - 10);
      }
    }
  });

  it("leaves out what a link already says", () => {
    const { html } = compose({
      ...fields,
      lead: "Show your skills",
      infoLabel: "More info at:",
      cta: "www.hackudc.com",
      qr: "https://hackudc.com",
      stamp: "Register now",
      organizer: "Organized by:",
      partners: "Partners:",
    });
    expect(html).toBe(compose(fields).html);
  });

  it("escapes every field and links the published cast", () => {
    const { html, brand } = compose(fields);
    expect(html).toContain("Registration &lt;is&gt; open!");
    expect(html).toContain('<html lang="en">');
    const art = brand.sources().filter((source) => !source.endsWith(".woff2"));
    expect(art.sort((a, b) => a.localeCompare(b))).toEqual([
      "brand-dir:characters/crab-laptop.png",
      "brand-dir:characters/emilia-kick.png",
      "brand-dir:characters/shrimp.png",
      "brand-dir:illustrations/gallery-1.svg",
      "brand-dir:illustrations/seagull-wings-up.svg",
      "brand-dir:logos/hackudc-2027-horizontal-navy.svg",
      "brand-dir:partners/gpul-cream.svg",
      "brand-dir:partners/mlh-trust-badge-2027.svg",
    ]);
  });

  it("draws the video on even sides and ends it on the empty sky it starts with", () => {
    const { html } = compose(fields, "mp4");
    expect(html).toContain('data-width="1200" data-height="628"');
    expect(html).toContain("#stage { animation: out 600ms ease-in 7.2s forwards; }");
    expect(html).toContain(":where(#stage > *) { animation: fade 600ms linear 300ms both; }");
  });
});
