/** Each entry opens history on top of the screen it came from, so Back returns there (#574). */
export const SCAN_LOG_ROUTES = {
  account: "/(tabs)/others/scan-log",
  scanner: "/scan/scan-log",
} as const;
