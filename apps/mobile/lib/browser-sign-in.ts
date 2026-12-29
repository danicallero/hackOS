import * as WebBrowser from "expo-web-browser";

/**
 * H18, H43: signs in to another service in the system browser, which returns to the app with the
 * answer. Null when the person closed it or did not accept.
 */
export async function signInWithBrowser(
  url: string,
  callbackUrl: string,
): Promise<{ code: string; state: string; params: URLSearchParams } | null> {
  const result = await WebBrowser.openAuthSessionAsync(url, callbackUrl);
  if (result.type !== "success") return null;
  const params = new URL(result.url).searchParams;
  const code = params.get("code");
  const state = params.get("state");
  return code && state ? { code, state, params } : null;
}
