import { config } from "../../../config.js";
import { type ConfigurationProblem, type SocialProvider, SocialProviderError } from "./provider.js";
import { createZernioProvider } from "./zernio.js";

function required(variable: ConfigurationProblem["variable"]): string {
  const value = config[variable];
  if (value) return value;
  throw new SocialProviderError("provider_not_configured", {
    configuration: { variable, problem: "missing" },
  });
}

/**
 * The provider of this deployment, or `provider_not_configured` naming the first missing variable.
 * Its profile at Zernio is named after the web address, which a copied key does not change.
 */
export function socialProvider(): SocialProvider {
  return createZernioProvider({
    apiUrl: config.ZERNIO_API_URL,
    apiKey: required("ZERNIO_API_KEY"),
    profileId: required("ZERNIO_PROFILE_ID"),
    profileName: new URL(config.WEB_URL).host,
    webhookSecret: config.ZERNIO_WEBHOOK_SECRET,
  });
}
