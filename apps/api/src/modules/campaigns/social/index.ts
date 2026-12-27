import type { CampaignNetwork } from "@hackos/shared/campaigns";
import { config } from "../../../config.js";
import {
  type ConfigurationProblem,
  type SocialProvider,
  SocialProviderError,
  type SocialWebhookReader,
} from "./provider.js";
import { createZernioProvider } from "./zernio.js";

function required(variable: ConfigurationProblem["variable"]): string {
  const value = config[variable];
  if (value) return value;
  throw new SocialProviderError("provider_not_configured", {
    configuration: { variable, problem: "missing" },
  });
}

/**
 * `provider_not_configured` naming the first missing variable. Its profile at Zernio is named after
 * the web address, which a copied key does not change.
 */
export function zernioProvider(): SocialProvider & SocialWebhookReader {
  return createZernioProvider({
    apiUrl: config.ZERNIO_API_URL,
    apiKey: required("ZERNIO_API_KEY"),
    profileId: required("ZERNIO_PROFILE_ID"),
    profileName: new URL(config.WEB_URL).host,
    webhookSecret: config.ZERNIO_WEBHOOK_SECRET,
  });
}

export interface SocialPublisher {
  id: string;
  /** Whose channels these are, so other settings never get a list kept for the previous ones. */
  account: () => string;
  /** Throws `provider_not_configured` when this deployment does not use it. */
  connect: () => SocialProvider;
}

const zernio: SocialPublisher = {
  id: "zernio",
  account: () => config.ZERNIO_PROFILE_ID ?? "",
  connect: zernioProvider,
};

/** Each network has one publisher, so a post can never go out through two (#1420). */
export const PUBLISHER_OF: Record<CampaignNetwork, SocialPublisher> = {
  instagram: zernio,
  linkedin: zernio,
  x: zernio,
};

export const socialProvider = (network: CampaignNetwork): SocialProvider =>
  PUBLISHER_OF[network].connect();
