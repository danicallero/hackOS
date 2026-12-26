import type { BrandAsset, BrandLibrary, BrandStage } from "../brand/library.js";

/** #1420: a block's place in a composition, and what templates need to draw something in it. */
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

export function need<T>(assets: Readonly<Record<string, T>>, name: string, library: BrandLibrary) {
  const asset = assets[name];
  if (!asset) throw new Error(`${library.id} has no ${name}`);
  return asset;
}
