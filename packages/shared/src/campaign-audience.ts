import { EDITION_KEY_PATTERN } from "@hackos/shared/editions";
import { LANGS } from "@hackos/shared/locale";
import { ATTENDANCE_KINDS } from "@hackos/shared/onboarding";
import { z } from "zod";

/** #1420: who a campaign email is for, as filters over its edition and, when named, past ones. */
export const CAMPAIGN_AUDIENCE_VERSION = 1;
export const CAMPAIGN_AUDIENCE_MAX_GROUPS = 10;
export const CAMPAIGN_AUDIENCE_MAX_IDS = 20;
export const CAMPAIGN_AUDIENCE_MAX_PEOPLE = 100;

/** H14: the states an applicant sees. A decision that was not sent yet counts as `review`. */
export const CAMPAIGN_AUDIENCE_APPLICATION_STATUSES = [
  "draft",
  "review",
  "waitlist",
  "accepted",
  "confirmed",
  "declined",
  "rejected",
  "expired",
] as const;

export type CampaignAudienceApplicationStatus =
  (typeof CAMPAIGN_AUDIENCE_APPLICATION_STATUSES)[number];

const MAX_INT4 = 2147483647;

function choices<T extends z.ZodType>(item: T, max: number) {
  return z
    .array(item)
    .min(1)
    .max(max)
    .refine((values) => new Set(values).size === values.length, { message: "Must not repeat" });
}

const id = z.number().int().positive().max(MAX_INT4);
const ids = choices(id, CAMPAIGN_AUDIENCE_MAX_IDS);

/** The editions a group reads, the campaign's or past ones (#2139). Without it, only the campaign's. */
const editions = choices(
  z.string().regex(EDITION_KEY_PATTERN),
  CAMPAIGN_AUDIENCE_MAX_IDS,
).optional();

const groupSchema = z.discriminatedUnion("type", [
  /** H8: whoever a role lets into the campaign's edition. */
  z.object({ type: z.literal("access") }).strict(),
  /** H15: whoever has a place, confirmed or not, thanks to an application. */
  z.object({ type: z.literal("place") }).strict(),
  z
    .object({
      type: z.literal("attendance"),
      kinds: choices(z.enum(ATTENDANCE_KINDS), ATTENDANCE_KINDS.length),
      editions,
    })
    .strict(),
  z
    .object({
      type: z.literal("application"),
      applicationIds: ids,
      statuses: choices(
        z.enum(CAMPAIGN_AUDIENCE_APPLICATION_STATUSES),
        CAMPAIGN_AUDIENCE_APPLICATION_STATUSES.length,
      ),
    })
    .strict(),
  /** Whoever sent an application to the campaign's edition, whatever became of it (#2139). */
  z.object({ type: z.literal("applied") }).strict(),
  z.object({ type: z.literal("role"), roleIds: ids }).strict(),
  z.object({ type: z.literal("sponsor_company") }).strict(),
  z.object({ type: z.literal("checked_in"), editions }).strict(),
  z
    .object({ type: z.literal("people"), userIds: choices(id, CAMPAIGN_AUDIENCE_MAX_PEOPLE) })
    .strict(),
]);

/** H51: what an email is, which decides whether it needs consent for promotional email. */
export const CAMPAIGN_EMAIL_PURPOSES = ["promotional", "event"] as const;
export type CampaignEmailPurpose = (typeof CAMPAIGN_EMAIL_PURPOSES)[number];

/** Information about an event is for the people of that event, not for those of past ones. */
const readsEditions = (group: z.infer<typeof groupSchema>) =>
  "editions" in group && group.editions !== undefined;

/**
 * Everyone in at least one `include` group, minus everyone in any `exclude` group, and, with
 * `languages`, only the people who use one of them. `include` is required, so nothing chosen is
 * never everyone.
 */
export const campaignAudienceSchema = z
  .object({
    version: z.literal(CAMPAIGN_AUDIENCE_VERSION),
    include: z.array(groupSchema).min(1).max(CAMPAIGN_AUDIENCE_MAX_GROUPS),
    exclude: z.array(groupSchema).max(CAMPAIGN_AUDIENCE_MAX_GROUPS).default([]),
    languages: choices(z.enum(LANGS), LANGS.length).optional(),
    /** H51: `event` also reaches who has not agreed to promotional email. Absent, promotional. */
    purpose: z.literal("event").optional(),
  })
  .strict()
  .refine(({ purpose, include }) => !purpose || !include.some(readsEditions), {
    message: "An email about the event cannot go to past editions",
    path: ["purpose"],
  });

export type CampaignAudience = z.infer<typeof campaignAudienceSchema>;

export const campaignEmailPurpose = (audience: CampaignAudience | null): CampaignEmailPurpose =>
  audience?.purpose ?? "promotional";

/** H15: whether anybody in the audience may get the link to give back a place. */
export const offersPlaceLink = (audience: CampaignAudience | null): boolean =>
  audience?.purpose === "event" && !audience.exclude.some(({ type }) => type === "place");
export type CampaignAudienceGroup = z.infer<typeof groupSchema>;

/** Why someone in the audience gets no email; each person counts once, under the first that applies. */
export const CAMPAIGN_AUDIENCE_LEFT_OUT_REASONS = [
  "review_account",
  "account_closed",
  "no_verified_address",
  /** Their address refused an earlier campaign email for good (#1420). */
  "address_bounced",
  /** H51: they never said yes to promotional email, or took it back. */
  "no_consent",
  "duplicate_address",
] as const;

export type CampaignAudienceLeftOutReason = (typeof CAMPAIGN_AUDIENCE_LEFT_OUT_REASONS)[number];

/** Counts come in steps of this size, and a smaller group is left out of them. */
export const CAMPAIGN_AUDIENCE_COUNT_STEP = 5;

/** Both ends included. */
export interface CampaignAudienceRange {
  from: number;
  to: number;
}

export interface CampaignAudienceCount {
  recipients: CampaignAudienceRange;
  leftOut: Record<CampaignAudienceLeftOutReason, CampaignAudienceRange>;
  /**
   * Chosen groups with too few people to count: no number here takes them into account. People
   * chosen by hand are not in the numbers either, however many they are.
   */
  smallGroups: number;
  /** Whether people without consent for promotional email are in `leftOut`, not in `recipients`. */
  promotionalConsentApplied: boolean;
}

/** Someone to choose by hand. The address tells apart two people with the same name. */
export interface CampaignAudiencePerson {
  id: number;
  name: string | null;
  surname: string | null;
  email: string;
}

export interface CampaignAudienceEdition {
  eventKey: string;
  name: string;
}

export interface CampaignAudienceOptions {
  /** The campaign's own. */
  edition: CampaignAudienceEdition;
  /** Newest first. Edition names are public; who was in them is not. */
  pastEditions: CampaignAudienceEdition[];
  /** H8: reading a past edition needs `campaigns:past-editions` (#2139). */
  canUsePastEditions: boolean;
  /** H54: a group by application needs `applications:review`. */
  canUseApplications: boolean;
  applications: { id: number; name: string }[];
  roles: { id: number; name: string }[];
}
