import { withoutTrailingSlashes } from "@hackos/shared/url";

/**
 * Production is the default for installed builds. The developer switch replaces it at runtime: read
 * it live, never capture it in a module constant.
 */
export const PRODUCTION_API_URL = "https://api.hackudc.com";
/**
 * Explicit Expo env override for local/preview development servers. Release
 * builds bake the production URL into `EXPO_PUBLIC_API_URL` (EAS production
 * environment); that is not an override, or it would force development mode
 * onto production and leave the switch unable to reach staging (#935).
 */
export function localApiUrlOverride(value: string | undefined): string | null {
  const url = withoutTrailingSlashes(value?.trim() ?? "");
  return url && url !== PRODUCTION_API_URL ? url : null;
}
export const LOCAL_API_URL_OVERRIDE = localApiUrlOverride(process.env.EXPO_PUBLIC_API_URL);
export const DEVELOPMENT_API_URL = LOCAL_API_URL_OVERRIDE ?? "https://api.dani.md";

export let API_URL = PRODUCTION_API_URL;

const apiUrlListeners = new Set<() => void>();
export function onApiUrlChange(listener: () => void): () => void {
  apiUrlListeners.add(listener);
  return () => {
    apiUrlListeners.delete(listener);
  };
}
export function setApiUrl(url: string): void {
  if (API_URL === url) return;
  API_URL = url;
  for (const listener of apiUrlListeners) listener();
}

export const EVENT_WEBSITE_URL =
  process.env.EXPO_PUBLIC_EVENT_WEBSITE_URL ?? "https://os.hackudc.com";

export const EVENT_WEBSITE_DISPLAY = EVENT_WEBSITE_URL.replace(/^https?:\/\//, "").replace(
  /\/$/,
  "",
);

/**
 * The App Store record of the published app (same value as `ascAppId` in
 * `eas.json`). Public: it is in the store URL. A deployment with its own app
 * sets `EXPO_PUBLIC_IOS_APP_STORE_ID` at build time (see BRANDING.md).
 */
const IOS_APP_STORE_ID = process.env.EXPO_PUBLIC_IOS_APP_STORE_ID ?? "6790912214";

/** #999: falls back to the event website when the iOS ID is not a number. */
export function storeUrl(platform: string, iosAppId = IOS_APP_STORE_ID) {
  if (platform === "android") return "market://details?id=com.hackudc.os";
  return iosAppId && /^\d+$/.test(iosAppId)
    ? `itms-apps://apps.apple.com/app/id${iosAppId}`
    : EVENT_WEBSITE_URL;
}
