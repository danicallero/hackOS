import QRCode from "qrcode";

/**
 * #1420: a QR code any campaign piece can draw, generated from the request instead of
 * shipped as art. It returns inline SVG in module units, so it stays sharp at any size and
 * needs no file in the brand folder. Error correction is Q, as in the API's stand codes
 * (`apps/api/src/modules/sponsors/stand-qr.ts`), so a sticker over it or a worn print
 * still scans.
 */

export interface QrStyle {
  /** Dark modules. */
  color: string;
  /** Behind the code, quiet zone included; transparent when left out. */
  background?: string;
  /** Light modules around the code; scanners need 4, a card that is already light can use less. */
  quietZone?: number;
  /**
   * `rounded` joins neighboring modules and rounds only their outer corners, with softened
   * corner eyes, as on the 2027 registration poster; `square` is the plain code. Modules
   * stay whole squares either way, so scanners read both.
   */
  shape?: "rounded" | "square";
}

export interface QrMatrix {
  size: number;
  /** Whether a module is dark; anything outside the code is light. */
  dark(row: number, col: number): boolean;
}

/** The longest text a campaign QR takes: a link, not a document. */
export const QR_MAX_LENGTH = 300;

export function qrMatrix(text: string): QrMatrix {
  if (text.length === 0 || text.length > QR_MAX_LENGTH) {
    throw new Error(`A QR code holds 1 to ${QR_MAX_LENGTH} characters, got ${text.length}`);
  }
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "Q" });
  const { size } = modules;
  // Outside the code is light: the bit matrix would wrap a column past the edge to the next row.
  const inside = (n: number) => n >= 0 && n < size;
  return { size, dark: (row, col) => inside(row) && inside(col) && Boolean(modules.get(row, col)) };
}

/** The 7 × 7 corner eyes: top left, top right and bottom left. */
function eyeCorners(size: number): [number, number][] {
  return [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ];
}

const inEye = (size: number, row: number, col: number) =>
  eyeCorners(size).some(([r, c]) => row >= r && row < r + 7 && col >= c && col < c + 7);

/** A rounded rectangle as a path, so eyes can cut their ring with the even-odd rule. */
function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}

/** Dark modules as horizontal runs, row by row. */
function runs(matrix: QrMatrix): { row: number; col: number; length: number }[] {
  const found: { row: number; col: number; length: number }[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.dark(row, col)) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.dark(row, col)) col += 1;
      found.push({ row, col: start, length: col - start });
    }
  }
  return found;
}

/** How round a module's outer corner is, in modules. */
const MODULE_RADIUS = 0.3;

/**
 * One module as a unit square whose corners round only where both sides next to the corner
 * are light, so neighbors join into one shape and the code keeps its square modules.
 */
function modulePath(matrix: QrMatrix, row: number, col: number, x: number, y: number): string {
  const light = (r: number, c: number) => !matrix.dark(r, c) || inEye(matrix.size, r, c);
  const up = light(row - 1, col);
  const down = light(row + 1, col);
  const left = light(row, col - 1);
  const right = light(row, col + 1);
  const r = MODULE_RADIUS;
  const [tl, tr, br, bl] = [up && left, up && right, down && right, down && left].map((round) =>
    round ? r : 0,
  ) as [number, number, number, number];
  const arc = (radius: number, toX: number, toY: number) =>
    radius > 0 ? `A${radius} ${radius} 0 0 1 ${toX} ${toY}` : "";
  return (
    `M${x + tl} ${y}H${x + 1 - tr}${arc(tr, x + 1, y + tr)}` +
    `V${y + 1 - br}${arc(br, x + 1 - br, y + 1)}` +
    `H${x + bl}${arc(bl, x, y + 1 - bl)}` +
    `V${y + tl}${arc(tl, x + tl, y)}z`
  );
}

function modulesPath(matrix: QrMatrix, quiet: number, shape: "rounded" | "square"): string {
  if (shape === "square") {
    return runs(matrix)
      .map(({ row, col, length }) => `M${col + quiet} ${row + quiet}h${length}v1h${-length}z`)
      .join("");
  }
  const parts: string[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (matrix.dark(row, col) && !inEye(matrix.size, row, col)) {
        parts.push(modulePath(matrix, row, col, col + quiet, row + quiet));
      }
    }
  }
  // Each eye is a ring and a center: three nested squares cut by the even-odd rule.
  for (const [row, col] of eyeCorners(matrix.size)) {
    const x = col + quiet;
    const y = row + quiet;
    parts.push(
      roundRect(x, y, 7, 7, 0.8) +
        roundRect(x + 1, y + 1, 5, 5, 0.4) +
        roundRect(x + 2, y + 2, 3, 3, 0.5),
    );
  }
  return parts.join("");
}

/** The code as an `<svg>` element that fills its box; size it with CSS or attributes. */
export function qrSvg(text: string, style: QrStyle): string {
  const matrix = qrMatrix(text);
  const quiet = style.quietZone ?? 4;
  const side = matrix.size + 2 * quiet;
  const background = style.background
    ? `<rect width="${side}" height="${side}" fill="${style.background}"/>`
    : "";
  const path = modulesPath(matrix, quiet, style.shape ?? "square");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="${style.shape === "rounded" ? "geometricPrecision" : "crispEdges"}" role="img" aria-label="QR">${background}<path fill="${style.color}" fill-rule="evenodd" d="${path}"/></svg>`;
}

/**
 * What a piece's QR code opens: its own `qr` field, or else its web address with `https://`
 * added when it has no scheme. Null when the piece has neither.
 */
export function qrTarget(fields: Readonly<Record<string, string>>): string | null {
  const explicit = fields.qr?.trim();
  if (explicit) return explicit;
  const address = fields.cta?.trim();
  if (!address) return null;
  const [host = "", rest = ""] = address.split(":", 2);
  const hasPort = host.includes(".") && !host.includes("/") && /^\d/.test(rest);
  const hasScheme = !hasPort && /^[a-z][a-z0-9+.-]*:/i.test(address);
  return hasScheme ? address : `https://${address}`;
}
