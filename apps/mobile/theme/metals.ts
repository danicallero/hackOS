interface Metal {
  light: string;
  base: string;
  deep: string;
  ink: string;
}

/** Struck metal looks the same in light and dark, so it does not follow the scheme. */
const METALS: readonly [Metal, Metal, Metal] = [
  { light: "#fff3b8", base: "#f7c948", deep: "#c4860c", ink: "#4a2f00" },
  { light: "#ffffff", base: "#d3dae3", deep: "#8a96a5", ink: "#27313d" },
  { light: "#ffdcbf", base: "#dd9560", deep: "#965327", ink: "#3b1a05" },
];

export function metalOf(rank: number): Metal {
  return METALS[Math.min(Math.max(rank, 1), METALS.length) - 1];
}
