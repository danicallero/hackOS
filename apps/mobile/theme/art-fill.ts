/** The mascot's one ink and its fills (H55): SVG markup takes no platform color. */
export const artFill = {
  light: { ink: "#000000", paper: "#f2f2f7", shade: "#dcdce3" },
  dark: { ink: "#ffffff", paper: "#000000", shade: "#2c2c2e" },
  // Every category wash ends in violet, so her body takes its darkest shade in both appearances.
  wash: { ink: "#ffffff", paper: "#1f1a33", shade: "#3a3358" },
} as const;
