import {
  CAMPAIGN_NETWORKS,
  type CampaignChannel,
  type CampaignChannelFailure,
  type CampaignChannelList,
  type CampaignNetwork,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { pool } from "../../../db/pool.js";
import { isSyntheticOperator } from "../../../lib/fixture-subject-scope.js";
import { sharedCache } from "../../../lib/shared-cache.js";
import { ServiceUnavailableError } from "../../../runtime/errors.js";
import { PUBLISHER_OF, type SocialPublisher, socialProvider } from "./index.js";
import {
  CONFIGURATION_REASONS,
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
async function readChannels({ id, account }: SocialPublisher, provider: SocialProvider) {
  return sharedCache<ListOutcome>(
    "social-channels",
    `${id}:${await account()}`,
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

interface PublisherOutcome {
  networks: CampaignNetwork[];
  isOff: boolean;
  outcome: ListOutcome;
}

async function askPublisher(publisher: SocialPublisher): Promise<PublisherOutcome> {
  const networks = CAMPAIGN_NETWORKS.filter((network) => PUBLISHER_OF[network] === publisher);
  let provider: SocialProvider;
  try {
    provider = await publisher.connect();
  } catch (error) {
    return { networks, isOff: true, outcome: failureOf(error) };
  }
  return { networks, isOff: false, outcome: await readChannels(publisher, provider) };
}

/** All at once, so one that is slow does not add its wait to the others'. */
const askPublishers = (): Promise<PublisherOutcome[]> =>
  Promise.all([...new Set(Object.values(PUBLISHER_OF))].map(askPublisher));

const PROBLEMS: Record<ConfigurationProblem["problem"], string> = {
  missing: "is not set",
  refused: "was refused by the provider",
  other_environment: "belongs to another environment",
  server_not_chosen: "The edition has no Discord server",
};

function detailsOf({ configuration }: ListFailure): Omit<CampaignChannelFailure, "networks"> {
  if (!configuration) return { code: ERROR_REASONS.SOCIAL_PROVIDER_UNAVAILABLE };
  const { variable, problem } = configuration;
  return { code: CONFIGURATION_REASONS[problem], ...(variable && { variable }) };
}

function unavailable(failure: ListFailure): ServiceUnavailableError {
  const { configuration, retryAfterSeconds } = failure;
  const message = configuration
    ? [configuration.variable, PROBLEMS[configuration.problem]].filter(Boolean).join(" ")
    : "The social provider did not answer as expected";
  return new ServiceUnavailableError(message, { ...detailsOf(failure) }, retryAfterSeconds);
}

/** The 503 of an error of the provider, naming the variable when it is one. */
export const socialUnavailable = (error: unknown) => unavailable(failureOf(error).failure);

/** 503 with what is missing when this deployment or the edition cannot publish on the network. */
export async function assertCanPublishOn(network: CampaignNetwork): Promise<void> {
  try {
    await socialProvider(network);
  } catch (error) {
    throw socialUnavailable(error);
  }
}

/** The channels of each network whose provider answers. The others are missing, not empty. */
export type ChannelsNow = ReadonlyMap<CampaignNetwork, readonly CampaignChannel[]>;

/**
 * For checking a chosen channel, never inside a transaction: it may wait for the providers. One
 * that is off, down or refuses us stops nobody from approving, because it says nothing about the
 * channel and `publish` asks again before every post.
 */
export async function channelsNow(): Promise<ChannelsNow> {
  const now = new Map<CampaignNetwork, CampaignChannel[]>();
  for (const { networks, outcome } of await askPublishers()) {
    if (!("channels" in outcome)) continue;
    for (const network of networks) {
      now.set(
        network,
        outcome.channels.filter((channel) => channel.network === network),
      );
    }
  }
  return now;
}

/**
 * H54: the channels are the organization's real accounts, so a review account sees none. A provider
 * that fails hides only its own channels, and one that is not set up is not a failure while
 * another is.
 */
export async function listCampaignChannels(actorId: number): Promise<CampaignChannelList> {
  if (await isSyntheticOperator(pool, actorId)) return { items: [], unavailable: [] };
  const asked = await askPublishers();
  const inUse = asked.filter(({ isOff }) => !isOff);
  const relevant = inUse.length > 0 ? inUse : asked;
  const items: CampaignChannel[] = [];
  const failures: (ListFailure & { networks: CampaignNetwork[] })[] = [];
  for (const { networks, outcome } of relevant) {
    if ("failure" in outcome) failures.push({ ...outcome.failure, networks });
    else items.push(...outcome.channels.filter(({ network }) => networks.includes(network)));
  }
  if (failures.length === relevant.length) {
    // One with its variables set is closer to working than one that nobody has set up.
    const isSetUp = ({ configuration }: ListFailure) => configuration?.problem !== "missing";
    const failure = failures.find(isSetUp) ?? failures[0];
    if (failure) throw unavailable(failure);
  }
  return {
    items,
    unavailable: failures.map((failure) => ({ networks: failure.networks, ...detailsOf(failure) })),
  };
}

/** Null when no provider has it. A provider that fails might, so then nobody can say. */
export async function findCampaignChannel(
  actorId: number,
  channelId: string,
): Promise<CampaignChannel | null> {
  const { items, unavailable: silent } = await listCampaignChannels(actorId);
  const found = items.find(({ id }) => id === channelId);
  if (found) return found;
  if (silent.length === 0) return null;
  throw new ServiceUnavailableError("A social provider did not answer as expected", {
    code: ERROR_REASONS.SOCIAL_PROVIDER_UNAVAILABLE,
  });
}
