// `hackOS/42 (iPhone 15 Pro; iOS 18.1)` (apps/mobile/lib/client-build.ts); older builds send the
// platform default.
const APP_USER_AGENT = /^hackOS(?:\/\S+)? \(([^;)]+)/;

const BROWSERS: readonly [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
  [/Expo|okhttp|CFNetwork/i, "hackOS app"],
];
const SYSTEMS: readonly [RegExp, string][] = [
  [/iPhone|iPad|iOS/, "iOS"],
  [/Android/, "Android"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Windows/, "Windows"],
  [/Linux/, "Linux"],
];

const firstMatch = (names: readonly [RegExp, string][], userAgent: string) =>
  names.find(([pattern]) => pattern.test(userAgent))?.[1];

/** "Safari, macOS"; empty when the user agent says nothing. */
export function deviceName(userAgent: string | null | undefined): string {
  if (!userAgent) return "";
  const appModel = APP_USER_AGENT.exec(userAgent)?.[1]?.trim();
  if (appModel) return `hackOS app, ${appModel}`;
  return [firstMatch(BROWSERS, userAgent), firstMatch(SYSTEMS, userAgent)]
    .filter(Boolean)
    .join(", ");
}
