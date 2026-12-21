import type { BrandAsset, BrandLibrary, BrandStage } from "../brand/library.js";

/** #1420: placing brand art and boxes on a template's canvas, in its own units. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const px = (value: number) => `${Math.round(value)}px`;

export const at = (box: Box) =>
  `left:${px(box.left)};top:${px(box.top)};width:${px(box.width)};height:${px(box.height)}`;

export function img(brand: BrandStage, asset: BrandAsset, box: Box, id: string) {
  const placed = brand.use(asset);
  return `<img id="${id}" class="art" src="${placed.src}" style="${at(box)}" alt="" />`;
}

export function need(
  assets: Readonly<Record<string, BrandAsset>>,
  name: string,
  library: BrandLibrary,
) {
  const asset = assets[name];
  if (!asset) throw new Error(`${library.id} has no ${name}`);
  return asset;
}

/** The outline of the red edition tag, notched on the left and pointed on the right. */
export const TAG_OUTLINE =
  "polygon(0 0, calc(100% - 22px) 0, 100% 50%, calc(100% - 22px) 100%, 0 100%, 22px 50%)";
