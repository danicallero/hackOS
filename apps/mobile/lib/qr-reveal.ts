import { create } from "qrcode";

/** How long the modules take to spread from the center to the corners. */
export const QR_REVEAL_MS = 600;
/** Diameter of the clear circle in the middle, as a share of the code's side. */
export const QR_BADGE_SHARE = 0.24;

const FINDER_SIZE = 7;

/** One dark module; `delay` (0 to 1) is its distance from the center. */
export type QrModule = {
  x: number;
  y: number;
  delay: number;
  /** Corners with no neighbor on either side, clockwise from the top left. */
  round: [boolean, boolean, boolean, boolean];
};

/** A finder square, by its center; it grows as one shape. */
export type QrFinder = { x: number; y: number; delay: number };

export type QrCodeShape = { size: number; modules: QrModule[]; finders: QrFinder[] };

export function qrShape(value: string): QrCodeShape {
  // The highest correction level keeps the code readable around the center badge.
  const { modules } = create(value, { errorCorrectionLevel: "H" });
  const size = modules.size;
  const center = size / 2;
  const reach = Math.hypot(center - 0.5, center - 0.5);
  const delayAt = (x: number, y: number) => Math.hypot(x - center, y - center) / reach;
  const inFinder = (x: number, y: number) => {
    const near = (position: number) => position < FINDER_SIZE;
    const far = (position: number) => position >= size - FINDER_SIZE;
    return (near(y) && (near(x) || far(x))) || (far(y) && near(x));
  };
  const dark = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < size &&
    y < size &&
    Boolean(modules.data[y * size + x]) &&
    !inFinder(x, y) &&
    Math.hypot(x + 0.5 - center, y + 0.5 - center) > (size * QR_BADGE_SHARE) / 2 + 0.5;

  const result: QrModule[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!dark(x, y)) continue;
      const left = dark(x - 1, y);
      const right = dark(x + 1, y);
      const up = dark(x, y - 1);
      const down = dark(x, y + 1);
      result.push({
        x: x + 0.5,
        y: y + 0.5,
        delay: delayAt(x + 0.5, y + 0.5),
        round: [!up && !left, !up && !right, !down && !right, !down && !left],
      });
    }
  }
  const low = FINDER_SIZE / 2;
  const high = size - FINDER_SIZE / 2;
  const finders = [
    [low, low],
    [high, low],
    [low, high],
  ].map(([x = 0, y = 0]) => ({ x, y, delay: delayAt(x, y) }));
  return { size, modules: result, finders };
}

/** The SVG path, in module units, of the code at `progress` (0 to 1) of its reveal. */
export function qrRevealPath({ modules, finders }: QrCodeShape, progress: number): string {
  "worklet";
  // Back-out easing: each shape overshoots its size a little and settles.
  const grow = (delay: number) => {
    const t = Math.min(1, Math.max(0, (progress - 0.5 * delay) / 0.5));
    return t === 1 ? 1 : 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
  };
  // A square of side `side` around (cx, cy). A counter-clockwise one cuts a hole.
  const square = (cx: number, cy: number, side: number, radii: number[], hole: boolean) => {
    const [tl = 0, tr = 0, br = 0, bl = 0] = radii;
    const l = cx - side / 2;
    const t = cy - side / 2;
    const r = l + side;
    const b = t + side;
    const arc = (radius: number, x: number, y: number) =>
      radius > 0 ? `A${radius} ${radius} 0 0 ${hole ? 0 : 1} ${x} ${y}` : "";
    return hole
      ? `M${l + tl} ${t}${arc(tl, l, t + tl)}V${b - bl}${arc(bl, l + bl, b)}H${r - br}` +
          `${arc(br, r, b - br)}V${t + tr}${arc(tr, r - tr, t)}Z`
      : `M${l + tl} ${t}H${r - tr}${arc(tr, r, t + tr)}V${b - br}${arc(br, r - br, b)}` +
          `H${l + bl}${arc(bl, l, b - bl)}V${t + tl}${arc(tl, l + tl, t)}Z`;
  };

  let path = "";
  for (const module of modules) {
    const scale = grow(module.delay);
    if (scale <= 0.01) continue;
    const radii = module.round.map((round) => (round ? scale / 2 : 0));
    path += square(module.x, module.y, scale, radii, false);
  }
  for (const finder of finders) {
    const scale = grow(finder.delay);
    if (scale <= 0.01) continue;
    const ring = (side: number, radius: number, hole: boolean) =>
      square(finder.x, finder.y, side * scale, Array(4).fill(radius * scale), hole);
    path += ring(7, 2.2, false) + ring(5, 1.4, true) + ring(3, 0.9, false);
  }
  return path;
}
