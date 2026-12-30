import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import type { TextStyle } from "../src/blocks/stage.js";
import { linesHeight } from "../src/blocks/stage.js";
import { textWidth } from "../src/blocks/text-fit.js";
import type { BrandAsset } from "../src/brand/library.js";
import { showcaseOf, winnersLayout, winnersTemplate } from "../src/templates/winners.js";
import {
  casesOf,
  composeWith,
  expectApart,
  expectLoadedWeights,
  inside,
  widest,
} from "./pieces.js";

const fields = {
  prize: "Mellor proxecto <novel>",
  project: "Marea & Vento",
  position: "2",
  team: "Os Percebes",
  members: "Uxía Lema, Brais Outes e Noa Castelo",
  sponsorLabel: "Premio de",
  sponsor: "Nimbora",
  edition: "5ª edición",
};
const longest = {
  prize: "Mellor proxecto con datos abertos (2027)",
  project: "Asistente galego de mobilidade accesible",
  team: "A cuadrilla das noites longas da Coruña!",
  members:
    "Uxía Lema Castiñeiras, Brais Outes Villaverde, Noa Castelo Montenegro, Martín Rial Vázquez e Sabela Figueroa Domínguez!!",
  sponsorLabel: "Premio ofrecido por:",
  sponsor: "Wolfram Maquinaria e Montaxes SL",
  edition: "Quinta edición",
};
const only = { prize: "Best hack", project: "Marea" };
const CASES = casesOf({
  "usual texts": fields,
  "longest texts": longest,
  "widest letters": { ...widest(winnersTemplate), position: "1" },
  "only prize and project": only,
  "no team": { ...only, members: fields.members, sponsor: "Nimbora" },
  "only the sponsor": { ...only, sponsor: "Nimbora" },
  "only the sponsor's label": { ...only, team: "Os Percebes", sponsorLabel: "Premio do público" },
});

const image = (width: number, height: number): BrandAsset => ({
  source: { from: "input", name: "project", path: "/tmp/project.png", type: "png" },
  width,
  height,
});

// #1420, H60: one prize and the project that won it.
describe("winners template", () => {
  it("uses its texts at their maximum length", () => {
    for (const [name, max] of Object.entries(winnersTemplate.fieldMaxLength ?? {})) {
      expect((longest as Record<string, string>)[name]?.length, name).toBe(max);
    }
  });

  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = winnersLayout(format, input);
    const { lockup, tag, bubble, ribbon, credits, team, members, sponsor } = layout;
    const [photo, alone] = [
      showcaseOf(layout.showcase, image(1600, 900)),
      showcaseOf(layout.showcase, undefined),
    ];
    for (const box of [lockup, tag, bubble, ribbon, credits, sponsor]) {
      if (box.width > 0) expect(inside(box, layout.safe)).toBe(true);
    }
    for (const box of [photo.photo, photo.medal, alone.trophy, alone.medal]) {
      expect(box && inside(box, layout.safe)).toBe(true);
    }
    const fixed = { lockup, tag, bubble, ribbon };
    expectApart({ ...fixed, credits, showcase: layout.showcase });
    expectApart({ medal: photo.medal, sponsor });
    expectApart({ medal: alone.medal, sponsor });
    expectApart({ ...fixed, team, members, sponsor, showcase: layout.showcase });
  });

  it.each(CASES)("fits every text of $name in its block with $text", ({ format, input }) => {
    const layout = winnersLayout(format, input);
    const texts: Record<string, string> = input;
    const check = (text: string | undefined, box: typeof layout.team, style: TextStyle) => {
      if (!text) return;
      expect(linesHeight(text, box.size, box.width, style)).toBeLessThanOrEqual(box.height + 0.5);
      for (const word of text.split(" ")) {
        expect(textWidth(style.font, word) * box.size).toBeLessThanOrEqual(box.width);
      }
    };
    check(texts.project, layout.project, { font: "arvoBold", max: 0, lineHeight: 1.06 });
    check(texts.team, layout.team, { font: "interBold", max: 0, lineHeight: 1.2 });
    check(texts.members, layout.members, { font: "interRegular", max: 0, lineHeight: 1.34 });
    const given = [texts.sponsorLabel, texts.sponsor].filter(Boolean);
    const lines = layout.sponsor.lines > 1 ? given : [given.join(" ")];
    const chip = Math.max(...lines.map((line) => textWidth("interBold", line ?? "")));
    expect(chip * layout.sponsor.size).toBeLessThanOrEqual(Math.max(0, layout.sponsor.width - 60));
    expect(layout.headline.lines).toBeLessThanOrEqual(2);
    for (const word of (texts.prize ?? "").toUpperCase().split(" ")) {
      expect(textWidth("arvoBold", word) * layout.headline.size).toBeLessThanOrEqual(
        layout.bubble.width - 260,
      );
    }
  });

  it.each(
    CASES.filter(({ name, text }) => name !== "1200 × 627" && text === "longest texts"),
  )("sets no text of $name under 20 px, not even the longest", ({ format, input }) => {
    const { scale, headline, project, team, members, sponsor, tag } = winnersLayout(format, input);
    const sizes = { headline, project, team, members, sponsor, tag };
    for (const [name, { size }] of Object.entries(sizes)) {
      expect(size * scale, name).toBeGreaterThanOrEqual(20);
    }
  });

  it("keeps the photo whole and in its own proportions", () => {
    for (const { format, input } of CASES) {
      const area = winnersLayout(format, input).showcase;
      for (const [width, height] of [
        [1600, 900],
        [900, 1600],
        [1000, 1000],
        [3000, 400],
      ] as const) {
        const { photo } = showcaseOf(area, image(width, height));
        if (!photo) throw new Error("no photo");
        expect((photo.width - 32) / (photo.height - 32)).toBeCloseTo(width / height);
        expect(inside(photo, area)).toBe(true);
      }
    }
  });

  it("says the position with its number, and draws a star without one", () => {
    for (const position of ["1", "2", "3"]) {
      const { html } = composeWith(winnersTemplate, { ...fields, position });
      expect(html).toContain(`text-anchor="middle">${position}</text>`);
    }
    const { html } = composeWith(winnersTemplate, only);
    expect(html).toContain('class="star"');
    expect(winnersTemplate.fieldValues?.position).toEqual(["1", "2", "3"]);
  });

  it("shows no names unless they are given, and declares what it reveals", () => {
    const { members: _, ...rest } = fields;
    expect(composeWith(winnersTemplate, rest).html).not.toContain('id="members"');
    expect(winnersTemplate.reveals).toEqual(["winners"]);
    expect(winnersTemplate.fieldReveals).toEqual({ members: "member-names" });
  });

  it("escapes every field and marks the language", () => {
    const { html } = composeWith(winnersTemplate, fields, CAMPAIGN_FORMATS.square, {
      project: image(1600, 900),
    });
    expect(html).toContain('<html lang="gl">');
    expect(html).toContain("Mellor proxecto &lt;novel&gt;");
    expect(html).toContain("Marea &amp; Vento");
    expect(html).toContain('id="project-image"');
  });

  it("asks only for the font weights the library loads", () => {
    expectLoadedWeights(composeWith(winnersTemplate, fields).html);
  });

  it("draws the trophy only where there is no photo, never too small", () => {
    for (const { format, input } of CASES) {
      const { trophy } = showcaseOf(winnersLayout(format, input).showcase, undefined);
      expect(trophy?.height).toBeGreaterThan(60);
    }
    const art = "repo:apps/render/art/trophy.png";
    expect(composeWith(winnersTemplate, fields).brand.sources()).toContain(art);
    const withPhoto = composeWith(winnersTemplate, fields, CAMPAIGN_FORMATS.square, {
      project: image(1600, 900),
    });
    expect(withPhoto.brand.sources()).not.toContain(art);
  });

  it("ends every entrance before the last frame, so a screen can loop it", () => {
    const { html } = composeWith(winnersTemplate, fields);
    const entering = html.match(/ both, /g)?.length;
    const leaving = [...html.matchAll(/leave 400ms linear ([\d.]+)s forwards/g)];
    expect(leaving).toHaveLength(entering ?? 0);
    for (const [, start] of leaving) expect(Number(start) + 0.4).toBeLessThanOrEqual(7.9);
    // The rays turn by exactly one of their 18 degree steps in the whole video.
    expect(html).toContain("transparent 9deg 18deg");
    expect(html).toContain("@keyframes spin { to { transform: rotate(18deg); } }");
  });
});
