import {
  CAMPAIGN_AUDIENCE_MAX_IDS,
  CAMPAIGN_AUDIENCE_MAX_PEOPLE,
  CAMPAIGN_AUDIENCE_VERSION,
  type CampaignAudience,
  type CampaignAudienceCount,
  type CampaignAudienceGroup,
  type CampaignAudienceOptions,
  type CampaignAudiencePerson,
  campaignAudienceSchema,
  campaignEmailPurpose,
} from "@hackos/shared/campaign-audience";
import { ApiError, api } from "@/lib/api";
import type { ServerStateKey } from "@/lib/server-state";

export type AudienceGroupType = CampaignAudienceGroup["type"];
export type AudienceSide = "include" | "exclude";

export const AUDIENCE_GROUP_TYPES: readonly AudienceGroupType[] = [
  "access",
  "place",
  "attendance",
  "application",
  "applied",
  "role",
  "sponsor_company",
  "checked_in",
  "people",
];

export const NEW_AUDIENCE: CampaignAudience = {
  version: CAMPAIGN_AUDIENCE_VERSION,
  include: [],
  exclude: [],
};

const NEW_GROUP: Record<AudienceGroupType, CampaignAudienceGroup> = {
  access: { type: "access" },
  place: { type: "place" },
  attendance: { type: "attendance", kinds: [] },
  application: { type: "application", applicationIds: [], statuses: [] },
  applied: { type: "applied" },
  role: { type: "role", roleIds: [] },
  sponsor_company: { type: "sponsor_company" },
  checked_in: { type: "checked_in" },
  people: { type: "people", userIds: [] },
};

export const newGroup = (type: AudienceGroupType): CampaignAudienceGroup => ({
  ...NEW_GROUP[type],
});

/** Only its own edition is the same as naming none, which is how the API keeps it. */
export function withEditions<T extends { editions?: string[] }>(
  { editions: _before, ...group }: T,
  chosen: string[],
  own: string,
): Omit<T, "editions"> & { editions?: string[] } {
  return chosen.length === 1 && chosen[0] === own ? group : { ...group, editions: chosen };
}

/** Each list a person has to choose from in a group. */
function choicesOf(group: CampaignAudienceGroup): readonly (readonly (string | number)[])[] {
  switch (group.type) {
    case "attendance":
      return [group.kinds, ...(group.editions ? [group.editions] : [])];
    case "checked_in":
      return group.editions ? [group.editions] : [];
    case "application":
      return [group.applicationIds, group.statuses];
    case "role":
      return [group.roleIds];
    case "people":
      return [group.userIds];
    default:
      return [];
  }
}

export type GroupFlaw = "empty" | "too_many";

export const groupMax = ({ type }: CampaignAudienceGroup): number =>
  type === "people" ? CAMPAIGN_AUDIENCE_MAX_PEOPLE : CAMPAIGN_AUDIENCE_MAX_IDS;

export function groupFlaw(group: CampaignAudienceGroup): GroupFlaw | null {
  const lengths = choicesOf(group).map(({ length }) => length);
  if (lengths.includes(0)) return "empty";
  return lengths.some((length) => length > groupMax(group)) ? "too_many" : null;
}

/** How many of these groups' people were chosen one by one. The count never has them (H54). */
export const chosenByHand = (groups: readonly CampaignAudienceGroup[]): number =>
  groups.reduce((sum, group) => sum + (group.type === "people" ? group.userIds.length : 0), 0);

/** The people an audience was refused for, because their accounts are closed. */
export function peopleRefusedIn(error: unknown): readonly number[] {
  const details = error instanceof ApiError ? error.details : null;
  const { userIds } = (details ?? {}) as { userIds?: number[] };
  return userIds ?? [];
}

/** H51: the API refuses past editions in an email that does not ask for consent. */
export const reachesPastWithoutConsent = ({ purpose, include }: CampaignAudience): boolean =>
  purpose === "event" && include.some((group) => "editions" in group && group.editions);

/** Whether the API would store it. Null is an email that nobody has chosen an audience for. */
export const audienceFits = (audience: CampaignAudience | null): boolean =>
  audience === null || campaignAudienceSchema.safeParse(audience).success;

/** The same without these people. Null when nobody is left to write to. */
export function audienceWithout(
  audience: CampaignAudience,
  userIds: readonly number[],
): CampaignAudience | null {
  const without = (groups: CampaignAudienceGroup[]) =>
    groups.flatMap((group): CampaignAudienceGroup[] => {
      if (group.type !== "people") return [group];
      const kept = group.userIds.filter((id) => !userIds.includes(id));
      return kept.length > 0 ? [{ ...group, userIds: kept }] : [];
    });
  const left = {
    ...audience,
    include: without(audience.include),
    exclude: without(audience.exclude),
  };
  return audienceFits(left) ? left : null;
}

/** With nothing chosen it is no audience at all, which is never everyone. */
export const audienceOrNone = (audience: CampaignAudience): CampaignAudience | null =>
  audience.include.length + audience.exclude.length + (audience.languages?.length ?? 0) > 0 ||
  audience.purpose
    ? audience
    : null;

const inOrder = (one: string | number, other: string | number) =>
  String(one).localeCompare(String(other));

// The database gives the keys back in its own order, and the order of a choice means nothing.
const comparable = (audience: CampaignAudience | null) =>
  audience && [
    ...[audience.include, audience.exclude].map((groups) =>
      groups.map((group) => [
        group.type,
        ...choicesOf(group).map((list) => [...list].sort(inOrder)),
      ]),
    ),
    [...(audience.languages ?? [])].sort(inOrder),
    campaignEmailPurpose(audience),
  ];

export const sameAudience = (
  left: CampaignAudience | null,
  right: CampaignAudience | null,
): boolean => JSON.stringify(comparable(left)) === JSON.stringify(comparable(right));

export const audienceOptionsKey = (campaignId: number): ServerStateKey => [
  "campaigns",
  "audience-options",
  campaignId,
];
export const audienceCountKey = (campaignId: number, audience: string): ServerStateKey => [
  "campaigns",
  "audience-count",
  campaignId,
  audience,
];

export const audiencePeopleKey = (
  campaignId: number,
  userIds: readonly number[],
): ServerStateKey => ["campaigns", "audience-people", campaignId, userIds.join(",")];

export const audienceApi = {
  people: async (
    campaignId: number,
    query: { q: string } | { ids: string },
    signal: AbortSignal,
  ) => {
    const path = `/api/campaigns/${campaignId}/audience/people`;
    return (await api.get<{ items: CampaignAudiencePerson[] }>(path, { query, signal })).items;
  },
  options: (campaignId: number, signal: AbortSignal) =>
    api.get<CampaignAudienceOptions>(`/api/campaigns/${campaignId}/audience/options`, { signal }),
  count: (campaignId: number, audience: CampaignAudience, signal: AbortSignal) =>
    api.post<CampaignAudienceCount>(`/api/campaigns/${campaignId}/audience/count`, audience, {
      signal,
    }),
};
