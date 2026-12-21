import { EVENT_WEBSITE_URL } from "./env";

export const NATIVE_PASSWORD_RESET_REDIRECT = "hackos://reset-password";

/**
 * Android is sent to the web reset form, not the app. The API callback appends Better Auth's token
 * to whichever URL this returns.
 */
export function passwordResetRedirect(platform = process.env.EXPO_OS): string {
  if (platform === "android") {
    return `${EVENT_WEBSITE_URL.replace(/\/+$/, "")}/reset-password`;
  }
  return NATIVE_PASSWORD_RESET_REDIRECT;
}
