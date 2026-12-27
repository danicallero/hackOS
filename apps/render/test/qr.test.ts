import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { QR_MAX_LENGTH, qrMatrix, qrSvg, qrTarget } from "../src/blocks/qr.js";

const URL = "https://www.hackudc.com";

/** Every dark module of the code, counted from the `square` path's runs. */
function pathModules(svg: string, quiet: number): Set<string> {
  const d = /d="([^"]*)"/.exec(svg)?.[1] ?? "";
  const found = new Set<string>();
  for (const [, x, y, length] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(length); i += 1) {
      found.add(`${Number(y) - quiet},${Number(x) - quiet + i}`);
    }
  }
  return found;
}

// #1420: the QR code any campaign piece draws, generated from the request.
describe("QR block", () => {
  it("encodes the text with error correction Q, as the stand codes do", () => {
    const matrix = qrMatrix(URL);
    const { modules } = QRCode.create(URL, { errorCorrectionLevel: "Q" });
    expect(matrix.size).toBe(modules.size);
    for (let row = 0; row < matrix.size; row += 1) {
      for (let col = 0; col < matrix.size; col += 1) {
        expect(matrix.dark(row, col)).toBe(Boolean(modules.get(row, col)));
      }
    }
  });

  it("draws exactly the dark modules in the square shape", () => {
    const matrix = qrMatrix(URL);
    const drawn = pathModules(qrSvg(URL, { color: "#000", quietZone: 4 }), 4);
    const dark = new Set<string>();
    for (let row = 0; row < matrix.size; row += 1) {
      for (let col = 0; col < matrix.size; col += 1) {
        if (matrix.dark(row, col)) dark.add(`${row},${col}`);
      }
    }
    expect(drawn).toEqual(dark);
  });

  it("sizes the view box to the code and its quiet zone", () => {
    const { size } = qrMatrix(URL);
    expect(qrSvg(URL, { color: "#000" })).toContain(`viewBox="0 0 ${size + 8} ${size + 8}"`);
    expect(qrSvg(URL, { color: "#000", quietZone: 2 })).toContain(
      `viewBox="0 0 ${size + 4} ${size + 4}"`,
    );
  });

  it("rounds modules and eyes on request, and paints a background only when given", () => {
    const rounded = qrSvg(URL, { color: "#141244", shape: "rounded" });
    expect(rounded).toContain('shape-rendering="geometricPrecision"');
    expect(rounded).toMatch(/d="M[^"]*A0\.3 0\.3/);
    expect(rounded).not.toContain("<rect");
    const square = qrSvg(URL, { color: "#141244", background: "#fafbfb" });
    expect(square).toContain('shape-rendering="crispEdges"');
    expect(square).toContain('fill="#fafbfb"');
  });

  it("reads every module outside the code as light", () => {
    const matrix = qrMatrix(URL);
    // The top-right eye's corner is dark; one column past it would wrap into the next row.
    expect(matrix.dark(0, matrix.size - 1)).toBe(true);
    expect(matrix.dark(1, -1)).toBe(false);
    expect(matrix.dark(0, matrix.size)).toBe(false);
    expect(matrix.dark(-1, 0)).toBe(false);
  });

  it("refuses empty or overlong text", () => {
    expect(() => qrMatrix("")).toThrow(/1 to 300/);
    expect(() => qrMatrix("x".repeat(QR_MAX_LENGTH + 1))).toThrow(/got 301/);
    expect(() => qrMatrix("x".repeat(QR_MAX_LENGTH))).not.toThrow();
  });

  it("opens the piece's own link, or its web address with https added", () => {
    expect(qrTarget({ qr: " https://hackudc.com/r ", cta: "www.hackudc.com" })).toBe(
      "https://hackudc.com/r",
    );
    expect(qrTarget({ cta: "www.hackudc.com" })).toBe("https://www.hackudc.com");
    expect(qrTarget({ cta: "http://gpul.org" })).toBe("http://gpul.org");
    expect(qrTarget({ cta: "mailto:info@gpul.org" })).toBe("mailto:info@gpul.org");
    expect(qrTarget({ cta: "hackudc.com:8080/r" })).toBe("https://hackudc.com:8080/r");
    expect(qrTarget({ cta: "tel:981000000" })).toBe("tel:981000000");
    expect(qrTarget({ headline: "HackUDC" })).toBeNull();
  });
});
