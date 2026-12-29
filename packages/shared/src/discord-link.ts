/** Opens the person's profile in Discord itself: its apps for iOS and Android claim this address. */
export const DISCORD_PROFILE_URL = "https://discord.com/users/";

/**
 * Where Discord's answer goes on to. Discord only returns to `/discord-role`, so the place travels
 * in the signed state (H43, #935).
 */
export const DISCORD_RETURNS = ["account", "public-profile", "onboarding", "app"] as const;
export type DiscordReturn = (typeof DISCORD_RETURNS)[number];

/** The mobile app takes this address back from the browser and finishes under its own session. */
export const DISCORD_APP_CALLBACK_URL = "hackos://discord-callback";

/**
 * Null for the page of the roles. The signature is not checked here: it only chooses among our own
 * pages, and the API verifies the state before linking anything.
 */
export function discordReturnOf(state: string | null): DiscordReturn | null {
  const payload = state?.split(".")[0];
  if (!payload) return null;
  try {
    const { returnTo } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return DISCORD_RETURNS.find((known) => known === returnTo) ?? null;
  } catch {
    return null;
  }
}
