type RuntimeConfig = {
  apiUrl?: string;
};

declare global {
  interface Window {
    __HACKOS_RUNTIME_CONFIG__?: RuntimeConfig;
  }
}

const normalizeOrigin = (value: string | undefined, fallback: string) => {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  return /^https?:\/\//i.test(trimmed) ? trimmed.replace(/\/$/, "") : `https://${trimmed}`;
};

const runtimeConfig = typeof window === "undefined" ? undefined : window.__HACKOS_RUNTIME_CONFIG__;

/**
 * One image serves staging and production: the server injects origins before
 * hydration.
 */
export const API_URL =
  runtimeConfig?.apiUrl ??
  normalizeOrigin(
    process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? process.env.API_DOMAIN,
    "http://localhost:3000",
  );

/** `NEXT_PUBLIC_IOS_APP_STORE_ID` overrides the ID; empty turns the offer off (BRANDING.md). */
const IOS_APP_STORE_ID = (process.env.NEXT_PUBLIC_IOS_APP_STORE_ID ?? "6790912214").trim();
export const IOS_APP_STORE_URL = /^\d+$/.test(IOS_APP_STORE_ID)
  ? `https://apps.apple.com/app/id${IOS_APP_STORE_ID}`
  : null;
