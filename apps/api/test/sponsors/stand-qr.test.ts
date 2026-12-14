import "./env.js";
import { describe, expect, it } from "vitest";

/** #935: printable stand QR sheet layout. */

const textLines = (svg: string) => svg.match(/<tspan /g)?.length ?? 0;

describe("stand QR sheet", () => {
  it("keeps a short company name on one line", async () => {
    const { standQrSvg } = await import("../../src/modules/sponsors/stand-qr.js");
    const svg = standQrSvg("STAND-ABCD", "Acme Labs");
    expect(svg).toContain("Acme Labs");
  });

  it("balances a long name over two lines at the space nearest the middle", async () => {
    const { standQrSvg } = await import("../../src/modules/sponsors/stand-qr.js");
    const short = standQrSvg("STAND-ABCD", "Acme Labs");
    const long = standQrSvg("STAND-ABCD", "International Business Machines Corporation");
    expect(textLines(short)).toBe(1);
    expect(textLines(long)).toBe(2);
    expect(long).toContain("International Business");
    expect(long).toContain("Machines Corporation");
  });

  it("does not split a long name that has no space", async () => {
    const { standQrSvg } = await import("../../src/modules/sponsors/stand-qr.js");
    const unbroken = standQrSvg("STAND-ABCD", "A".repeat(40));
    expect(textLines(unbroken)).toBe(1);
  });

  it("builds a file-system-safe filename", async () => {
    const { standQrFilename } = await import("../../src/modules/sponsors/stand-qr.js");
    expect(standQrFilename("Café  Ñandú & Co.", "STAND-ABCD")).toBe("cafe-nandu-co-STAND-ABCD.svg");
    expect(standQrFilename("???", "STAND-ABCD")).toBe("stand-STAND-ABCD.svg");
  });
});
