import type { DiscordAccountStatus } from "@hackos/shared/campaigns";
import { DISCORD_APP_CALLBACK_URL, type DiscordReturn } from "@hackos/shared/discord-link";
import { apiFetch } from "@/lib/api";
import { apiMutation } from "@/lib/api-mutation";
import { signInWithBrowser } from "@/lib/browser-sign-in";

const PATH = "/api/me/discord";

export function fetchDiscordAccount(): Promise<DiscordAccountStatus> {
  return apiFetch<DiscordAccountStatus>(PATH);
}

/** H43: takes away the roles it gave in Discord too. */
export function unlinkDiscordAccount(): Promise<DiscordAccountStatus> {
  return apiMutation<DiscordAccountStatus>(PATH, undefined, "DELETE");
}

/** H43, #935: resolves false when they closed the browser or did not accept in Discord. */
export async function linkDiscordAccount(): Promise<boolean> {
  const returnTo: DiscordReturn = "app";
  const { url } = await apiMutation<{ url: string }>(`${PATH}/connect`, { returnTo });
  const answer = await signInWithBrowser(url, DISCORD_APP_CALLBACK_URL);
  if (!answer) return false;
  await apiMutation(PATH, { code: answer.code, state: answer.state });
  return true;
}
