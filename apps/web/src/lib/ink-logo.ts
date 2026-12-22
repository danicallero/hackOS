import { useEffect, useState } from "react";

const OPAQUE = 127;
/** Share of its bounds that artwork must fill to count as a box; a disc fills 0.79. */
const BOX_SHARE = 0.9;
/** Share of a box's edge that must match for it to be a flat background, not a photo. */
const FLAT_SHARE = 0.8;
/** Above this share of white on the outline, white is the artwork and not a hole in it. */
const LIGHT_SHARE = 0.25;
/** The palest tone, so every part of a multicolour logo stays visible on ink. */
const MIN_TONE = 0.55;

type Color = readonly [number, number, number];
const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 0 for the background colour, 1 for clear artwork; the ramp keeps edges and JPEG noise smooth. */
function coverage(rgba: Uint8ClampedArray, i: number, paper: Color): number {
  const distance =
    Math.max(
      Math.abs((rgba[i] ?? 0) - paper[0]),
      Math.abs((rgba[i + 1] ?? 0) - paper[1]),
      Math.abs((rgba[i + 2] ?? 0) - paper[2]),
    ) / 255;
  const t = Math.min(1, Math.max(0, (distance - 0.06) / 0.19));
  return t * t * (3 - 2 * t);
}

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function boundsOf(rgba: Uint8ClampedArray, width: number, height: number, min: number): Box | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      if ((rgba[(y * width + x) * 4 + 3] ?? 0) <= min) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** The colour to drop: a box's own background, else whatever shows through the artwork. */
function findPaper(rgba: Uint8ClampedArray, width: number, height: number, box: Box): Color | null {
  const ring: number[] = [];
  let filled = 0;
  const outline: number[] = [];
  const opaqueAt = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && (rgba[(y * width + x) * 4 + 3] ?? 0) > OPAQUE;
  for (let y = box.y; y < box.y + box.height; y += 1)
    for (let x = box.x; x < box.x + box.width; x += 1) {
      const i = (y * width + x) * 4;
      const opaque = opaqueAt(x, y);
      if (opaque) filled += 1;
      const onRing =
        x === box.x || y === box.y || x === box.x + box.width - 1 || y === box.y + box.height - 1;
      if (opaque && onRing) ring.push(i);
      if (
        opaque &&
        !(opaqueAt(x - 1, y) && opaqueAt(x + 1, y) && opaqueAt(x, y - 1) && opaqueAt(x, y + 1))
      )
        outline.push(i);
    }
  if (filled >= box.width * box.height * BOX_SHARE) {
    const channel = (offset: number) => median(ring.map((i) => rgba[i + offset] ?? 0));
    const paper: Color = [channel(0), channel(1), channel(2)];
    const flat = ring.filter((i) => coverage(rgba, i, paper) < 0.5).length;
    return flat >= ring.length * FLAT_SHARE ? paper : null;
  }
  const white = outline.filter((i) => coverage(rgba, i, WHITE) < 0.5).length;
  return white > outline.length * LIGHT_SHARE ? BLACK : WHITE;
}

/**
 * One-colour version of a logo for a dark background (H41): its own background is dropped, the rest
 * turns white, and lighter or darker parts keep different opacities so they stay apart. Null when
 * there is no flat background to drop, as in a photo or a gradient.
 */
export function inkLogo(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { pixels: Uint8ClampedArray<ArrayBuffer>; box: Box; light: boolean } | null {
  const artwork = boundsOf(rgba, width, height, OPAQUE);
  const paper = artwork && findPaper(rgba, width, height, artwork);
  if (!paper) return null;
  const paperLuminance = luminance(...paper);
  const contrast = (i: number) =>
    Math.abs(luminance(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0) - paperLuminance);
  let strongest = 1;
  for (let i = 0; i < rgba.length; i += 4)
    if ((rgba[i + 3] ?? 0) > OPAQUE) strongest = Math.max(strongest, contrast(i));
  const pixels = new Uint8ClampedArray(rgba.length).fill(255);
  for (let i = 0; i < rgba.length; i += 4) {
    const tone = MIN_TONE + (1 - MIN_TONE) * Math.min(1, contrast(i) / strongest);
    pixels[i + 3] = (rgba[i + 3] ?? 0) * coverage(rgba, i, paper) * tone;
  }
  const box = boundsOf(pixels, width, height, 25);
  return box && { pixels, box, light: paper === BLACK };
}

interface InkLogo {
  src: string;
  /** White artwork with no background of its own: unreadable on a pale plate. */
  light: boolean;
}

const LONG_SIDE_PX = 480;

function draw(img: HTMLImageElement): InkLogo | null {
  const natural = { width: img.naturalWidth || 300, height: img.naturalHeight || 150 };
  const scale = LONG_SIDE_PX / Math.max(natural.width, natural.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(natural.width * scale));
  canvas.height = Math.max(1, Math.round(natural.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  const source = context.getImageData(0, 0, canvas.width, canvas.height);
  const result = inkLogo(source.data, canvas.width, canvas.height);
  if (!result) return null;
  const image = new ImageData(result.pixels, canvas.width, canvas.height);
  const { box } = result;
  canvas.width = box.width;
  canvas.height = box.height;
  context.putImageData(image, -box.x, -box.y);
  return { src: canvas.toDataURL("image/png"), light: result.light };
}

const converted = new Map<string, Promise<InkLogo | null>>();

function convert(url: string): Promise<InkLogo | null> {
  const known = converted.get(url);
  if (known) return known;
  const promise = new Promise<InkLogo | null>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        resolve(draw(img));
      } catch (error) {
        reject(error);
      }
    };
    img.onerror = () => reject(new Error("logo unavailable"));
    img.src = url;
  }).catch(() => {
    // Not remembered: a wall stays open for days and the next mount may have a connection.
    converted.delete(url);
    return null;
  });
  converted.set(url, promise);
  return promise;
}

/** Undefined while converting, null when the logo has to be shown as it is. */
export function useInkLogo(urls: (string | null | undefined)[]): InkLogo | null | undefined {
  const key = urls.filter(Boolean).join("\n");
  const [result, setResult] = useState<{ key: string; logo: InkLogo | null }>();
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let logo: InkLogo | null = null;
      for (const url of key ? key.split("\n") : []) {
        logo = await convert(url);
        if (logo) break;
      }
      if (!cancelled) setResult({ key, logo });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [key]);
  return result?.key === key ? result.logo : undefined;
}
