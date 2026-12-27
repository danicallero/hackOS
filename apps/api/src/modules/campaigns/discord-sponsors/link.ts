import { createHmac, timingSafeEqual } from "node:crypto";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { z } from "zod";
import { config } from "../../../config.js";
import { BadRequestError } from "../../../runtime/errors.js";

/** Enough to create an account and verify its email on the way. */
const VALID_MS = 2 * 60 * 60 * 1000;

const account = z.object({
  guildId: z.string(),
  id: z.string(),
  name: z.string(),
  expiresAt: z.number(),
});

/** Who pressed the button in Discord, as Discord itself signed it. */
export type DiscordAccount = Omit<z.infer<typeof account>, "expiresAt">;

/** Its key is derived for this purpose alone, so no other token passes as one. */
function signature(payload: string): Buffer {
  const key = createHmac("sha256", config.BETTER_AUTH_SECRET)
    .update("hackos:discord-sponsor-link:v1")
    .digest();
  return createHmac("sha256", key).update(payload).digest();
}

/**
 * #1420: Discord shows it only to who pressed the button, and that is what proves whose Discord
 * account it is. Nothing is stored until they confirm it signed in.
 */
export function signDiscordAccount(who: DiscordAccount, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...who, expiresAt: now + VALID_MS })).toString(
    "base64url",
  );
  return `${payload}.${signature(payload).toString("base64url")}`;
}

const invalid = () =>
  new BadRequestError("This link is not valid or has expired", {
    code: ERROR_REASONS.DISCORD_LINK_INVALID,
  });

export function readDiscordAccount(token: string, now = Date.now()): DiscordAccount {
  const [payload = "", mac = ""] = token.split(".", 2);
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid();
  const { expiresAt, ...who } = account.parse(
    JSON.parse(Buffer.from(payload, "base64url").toString()),
  );
  if (expiresAt < now) throw invalid();
  return who;
}

/** The token travels in the fragment, so request logs never receive it. */
export const sponsorPageUrl = (token: string): string =>
  `${withoutTrailingSlashes(config.WEB_URL)}/discord-role#token=${encodeURIComponent(token)}`;
