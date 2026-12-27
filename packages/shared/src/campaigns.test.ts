import { describe, expect, it } from "vitest";
import { missingCampaignPieceContent } from "./campaigns.js";

describe("missing content of a campaign piece (#1420)", () => {
  it("reports nothing when the three languages have the same names", () => {
    const variant = { fields: { title: "HackUDC" }, images: { logo: 4 } };
    expect(missingCampaignPieceContent({ es: variant, gl: variant, en: variant })).toEqual({});
  });

  it("names what each language lacks compared with the others", () => {
    expect(
      missingCampaignPieceContent({
        es: { fields: { title: "Hola", subtitle: "Marzo" }, images: { logo: 4 } },
        gl: { fields: { title: "Ola", note: "Gratis" }, images: {} },
      }),
    ).toEqual({
      es: { fields: ["note"], images: [] },
      gl: { fields: ["subtitle"], images: ["logo"] },
      en: { fields: ["note", "subtitle", "title"], images: ["logo"] },
    });
  });

  it("reports a language without a variant even when no name is used", () => {
    const empty = { fields: {}, images: {} };
    expect(missingCampaignPieceContent({ es: empty, en: empty })).toEqual({
      gl: { fields: [], images: [] },
    });
  });

  it("does not take an inherited property for a field", () => {
    expect(
      missingCampaignPieceContent({
        es: { fields: { constructor: "x" }, images: {} },
        gl: { fields: {}, images: {} },
        en: { fields: { constructor: "x" }, images: {} },
      }),
    ).toEqual({ gl: { fields: ["constructor"], images: [] } });
  });
});
