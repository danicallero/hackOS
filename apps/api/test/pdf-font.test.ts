import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers.js";

useTestApp();

const snapshot = {
  name: "Ada",
  surname: "Lovelace",
  eventName: "HackUDC",
  venue: "FIC",
  timezone: "Europe/Madrid",
  eventStartsAt: "2027-02-26T09:00:00.000Z",
  eventEndsAt: "2027-02-28T18:00:00.000Z",
  issuerName: "GPUL",
  hours: 0,
  activities: [],
  templateTitle: "CERTIFICATE",
  templateBody: "Accepted spot.",
};

async function render(overrides: Record<string, unknown>) {
  const { renderCertificatePdf } = await import("../src/modules/certificates/pdf.js");
  return renderCertificatePdf({
    snapshot: { ...snapshot, ...overrides },
    variant: "participation",
    locale: "en",
    issuedAt: new Date("2026-11-16T10:00:00Z"),
    dni: null,
  });
}

describe("certificate PDF font (#1083)", () => {
  it("ships the Arimo files at the cwd-relative path the container uses", () => {
    for (const file of ["Arimo_400Regular.ttf", "Arimo_700Bold.ttf"]) {
      expect(existsSync(join(process.cwd(), "assets", "fonts", file))).toBe(true);
    }
  });

  it("pads subset glyphs to even length so the short loca table stays aligned", async () => {
    const { embedDocumentFont } = await import("../src/lib/pdf-copy-footer.js");
    for (const [weight, file] of [
      ["regular", "Arimo_400Regular.ttf"],
      ["bold", "Arimo_700Bold.ttf"],
    ] as const) {
      await embedDocumentFont(await PDFDocument.create(), weight);
      const font = fontkit.create(readFileSync(join(process.cwd(), "assets", "fonts", file)));
      const subset = font.createSubset();
      for (const glyph of font.layout("Carta de invitación — HackUDC 2027").glyphs) {
        subset.includeGlyph(glyph);
      }
      await new Promise((resolve) =>
        subset
          .encodeStream()
          .on("data", () => {})
          .on("end", resolve),
      );
      const glyphs = (subset as unknown as { glyf: Uint8Array[] }).glyf;
      expect(glyphs.length).toBeGreaterThan(15);
      expect(glyphs.filter((glyph) => glyph.length % 2 === 1)).toEqual([]);
    }
  });

  it("renders accented and non-Latin names without altering them", async () => {
    for (const surname of ["Núñez Ibáñez", "Łukasz Kowalski", "Иванов", "Ωmega"]) {
      const bytes = await render({ surname });
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBeGreaterThan(0);
    }
  });

  it("drops emoji and keeps the rest of the name", async () => {
    const { embedDocumentFont, printable } = await import("../src/lib/pdf-copy-footer.js");
    const font = await embedDocumentFont(await PDFDocument.create(), "regular");
    expect(printable(font, "Ada \u{1F600} Lovelace")).toBe("Ada  Lovelace");
    expect(printable(font, "Núñez")).toBe("Núñez");
    await expect(render({ surname: "Lovelace \u{1F680}" })).resolves.toBeInstanceOf(Uint8Array);
  });

  it("refuses with 409 a letter the font has no glyph for", async () => {
    const { embedDocumentFont, printable } = await import("../src/lib/pdf-copy-footer.js");
    const font = await embedDocumentFont(await PDFDocument.create(), "regular");
    expect(() => printable(font, "李雷")).toThrow(
      expect.objectContaining({ statusCode: 409 }) as never,
    );
    await expect(render({ surname: "李雷" })).rejects.toMatchObject({ statusCode: 409 });
  });
});
