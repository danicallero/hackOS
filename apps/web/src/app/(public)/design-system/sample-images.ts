/** Pictures that stand in for uploads. A picture cannot read a token, so its colours are its own. */
const svg = (shape: string, width = 64, height = 64) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${shape}</svg>`)}`;

export const COMPANY_LOGO = svg('<circle cx="32" cy="32" r="24" fill="#334155"/>');
export const NEGATIVE_LOGO = svg(
  '<rect x="10" y="10" width="44" height="44" rx="8" fill="#e2e8f0"/>',
);
export const FULL_BLEED_LOGO = svg('<rect width="64" height="64" fill="#334155"/>');
/** Drawn, so no real person's photo ships with the page. */
export const PORTRAIT = svg(
  '<g transform="scale(5)"><rect width="64" height="64" fill="#7c9cb5"/><path d="M8 64c0-15 10-22 24-22s24 7 24 22z" fill="#334155"/><rect x="26" y="34" width="12" height="12" fill="#d9a27e"/><circle cx="32" cy="26" r="13" fill="#e8b591"/><path d="M18 26c0-12 6-16 14-16s14 4 14 16c-3-6-7-9-14-9s-11 3-14 9z" fill="#4a3222"/></g>',
  320,
  320,
);
export const PHOTOS = ["#2f6f9f", "#8a5a2b"].map((color, index) => ({
  objectKey: `photo-${index + 1}`,
  fileName: `photo-${index + 1}.jpg`,
  url: svg(`<rect width="480" height="360" fill="${color}"/>`, 480, 360),
}));
