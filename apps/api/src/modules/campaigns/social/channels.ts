import type { CampaignChannel, CampaignChannelList } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { config } from "../../../config.js";
import { pool } from "../../../db/pool.js";
import { isSyntheticOperator } from "../../../lib/fixture-subject-scope.js";
import { sharedCache } from "../../../lib/shared-cache.js";
import { ServiceUnavailableError } from "../../../runtime/errors.js";
import { socialProvider } from "./index.js";
import {
  type ConfigurationProblem,
  type SocialErrorCode,
  type SocialProvider,
  SocialProviderError,
} from "./provider.js";

const CACHE_SECONDS = 60;

interface ListFailure {
  code: SocialErrorCode;
  configuration?: ConfigurationProblem;
  retryAfterSeconds?: number;
}

type ListOutcome = { channels: CampaignChannel[] } | { failure: ListFailure };

function failureOf(error: unknown): { failure: ListFailure } {
  if (!(error instanceof SocialProviderError)) throw error;
  const { configuration, retryAfterSeconds } = error.details;
  return { failure: { code: error.code, configuration, retryAfterSeconds } };
}

/** Failures are kept as well: reloading the page must not add calls to a provider that says wait. */
function readChannels(provider: SocialProvider): Promise<ListOutcome> {
  return sharedCache<ListOutcome>(
    "social-channels",
    config.ZERNIO_PROFILE_ID ?? "",
    CACHE_SECONDS,
    async () => {
      try {
        return { channels: await provider.listChannels() };
      } catch (error) {
        return failureOf(error);
      }
    },
  );
}

const PROBLEMS: Record<ConfigurationProblem["problem"], string> = {
  missing: "is not set",
  refused: "was refused by the provider",
  other_environment: "belongs to another environment",
};

function unavailable({ configuration, retryAfterSeconds }: ListFailure): ServiceUnavailableError {
  if (!configuration) {
    return new ServiceUnavailableError(
      "The social provider did not answer as expected",
      { code: ERROR_REASONS.SOCIAL_PROVIDER_UNAVAILABLE },
      retryAfterSeconds,
    );
  }
  const { variable, problem } = configuration;
  const code =
    problem === "missing"
      ? ERROR_REASONS.SOCIAL_PROVIDER_NOT_CONFIGURED
      : ERROR_REASONS.SOCIAL_PROVIDER_REFUSED;
  return new ServiceUnavailableError(`${variable} ${PROBLEMS[problem]}`, { code, variable });
}

/** The 503 of an error of the provider, naming the variable when it is one. */
export const socialUnavailable = (error: unknown) => unavailable(failureOf(error).failure);

/** 503 naming the variable when this deployment cannot publish. */
export function configuredProvider(): SocialProvider {
  try {
    return socialProvider();
  } catch (error) {
    throw socialUnavailable(error);
  }
}

/** What the provider says, or null when it does not say. */
export type ChannelsNow = readonly CampaignChannel[] | null;

/**
 * For checking a chosen channel, never inside a transaction: it may wait for the provider. Null
 * when the provider is off, down or refuses us. That stops nobody from approving, because it says
 * nothing about the channel and `publish` asks again before every post.
 */
export async function channelsNow(): Promise<ChannelsNow> {
  try {
    const outcome = await readChannels(socialProvider());
    return "channels" in outcome ? outcome.channels : null;
  } catch (error) {
    failureOf(error);
    return null;
  }
}

/** H54: the channels are the organization's real accounts, so a review account sees none. */
export async function listCampaignChannels(actorId: number): Promise<CampaignChannelList> {
  const provider = configuredProvider();
  if (await isSyntheticOperator(pool, actorId)) return { items: [] };
  const outcome = await readChannels(provider);
  if ("failure" in outcome) throw unavailable(outcome.failure);
  return { items: outcome.channels };
}
