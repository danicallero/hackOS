/**
 * SVG markup takes literal colors, not the platform's dynamic ones: the
 * empty-state drawings (H55). `paper` matches the grouped page canvas.
 */
export const artColors = {
  light: { ink: "#000000", accent: "#ffffff", paper: "#f2f2f7" },
  dark: { ink: "#ffffff", accent: "#1c1c1e", paper: "#000000" },
} as const;
