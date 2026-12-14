import { i18nTextSchema, questionnaireSchema } from "@hackos/shared/questions";
import { z } from "zod";
import { visibilityEnum } from "../sponsors/schemas.js";

/** Schemas for the challenge-editing surface (H44). */

export const challengeIdParam = z.object({ id: z.coerce.number().int().positive() });

export const challengeVersionParam = challengeIdParam.extend({
  versionId: z.coerce.number().int().positive(),
});

const prizeSchema = z.object({
  name: z.string().min(1),
  link: z.string().url().nullish(),
});

/** Notes to the organisation; editable after reveal because they are never public. */
const notes = z.string().max(5000);

/**
 * Partial edit of the sponsor-owned surface of a challenge. `judgingPanelCriteria`
 * is the typed questionnaire the judges will fill in; it is validated against
 * the shared question catalog and locked after the first submitted
 * evaluation or completed queue entry.
 */
export const updateChallengeBody = z
  .object({
    title: z.string().min(1).optional(),
    titleI18n: i18nTextSchema.optional(), // per-language title (en/es/gl); title mirrors .en
    description: z.string().optional(),
    descriptionI18n: i18nTextSchema.nullish(), // per-language description
    criteria: z.string().nullable().optional(), // public-facing criteria text
    criteriaI18n: i18nTextSchema.nullish(), // per-language criteria
    prizes: z.array(prizeSchema).nullable().optional(),
    observations: notes.optional(),
    judgingPanelCriteria: questionnaireSchema.optional(),
    targetSeconds: z.number().int().min(30).max(7200).nullable().optional(), // presentation time per team
    maxInWaitingArea: z.number().int().min(0).nullable().optional(),
    mandatory: z.boolean().optional(),
    visibility: visibilityEnum.optional(),
    availableFrom: z.coerce.date().nullish(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: "no fields to update" });

export type UpdateChallengeBody = z.infer<typeof updateChallengeBody>;

/**
 * Public/general fields that are frozen for sponsor owners after reveal. The
 * presentation time is judging timing configuration and intentionally stays
 * sponsor-editable, as does the judging panel until the first evaluation is
 * submitted or a queue entry is completed. See
 * updateChallenge().
 */
export const CHALLENGE_GENERAL_FIELDS = [
  "title",
  "titleI18n",
  "description",
  "descriptionI18n",
  "criteria",
  "criteriaI18n",
  "prizes",
  "visibility",
  "availableFrom",
  "mandatory",
] as const;

/**
 * Admin-only creation of a challenge template bound to an enterprise (the
 * sponsor lifecycle, H43/H44). Starts life as draft + hidden; an admin later
 * publishes it to the public route.
 */
export const createChallengeBody = z
  .object({
    enterpriseId: z.number().int().positive(),
    // Omitted: named after the enterprise, for its representatives to rename (H44).
    title: z.string().min(1).optional(),
    titleI18n: i18nTextSchema.optional(),
    description: z.string().optional(),
    descriptionI18n: i18nTextSchema.nullish(),
    criteria: z.string().nullable().optional(),
    criteriaI18n: i18nTextSchema.nullish(),
    prizes: z.array(prizeSchema).nullable().optional(),
    observations: notes.optional(),
    judgingPanelCriteria: questionnaireSchema.optional(),
    targetSeconds: z.number().int().min(30).max(7200).nullable().optional(), // presentation time per team
    maxInWaitingArea: z.number().int().min(0).nullable().optional(),
    mandatory: z.boolean().optional(),
    availableFrom: z.coerce.date().nullish(),
  })
  .strict();

export type CreateChallengeBody = z.infer<typeof createChallengeBody>;

/**
 * Publishing a challenge (H45). `availableFrom` schedules the reveal: the public
 * route stays quiet until then. Omit it (or null) to reveal immediately.
 */
export const publishChallengeBody = z
  .object({
    availableFrom: z.coerce.date().nullish(),
  })
  .strict();

export type PublishChallengeBody = z.infer<typeof publishChallengeBody>;

/**
 * Admin bulk visibility flip (H45): select challenges in the list and reveal or
 * hide them in one call. `visible: true` makes them public immediately.
 */
export const bulkVisibilityBody = z
  .object({
    ids: z.array(z.number().int().positive()).min(1),
    visible: z.boolean(),
  })
  .strict();

export type BulkVisibilityBody = z.infer<typeof bulkVisibilityBody>;

/** H46: internal winner ranking — open-ended rank, not a fixed top-3. */
export const winnerRankParam = z.object({
  id: z.coerce.number().int().positive(),
  rank: z.coerce.number().int().min(1),
});

/** A direct operational alert, scoped to a challenge or (for staff) all admitted participants. */
export const challengeAlertBody = z
  .object({
    title: i18nTextSchema.refine((value) => Object.values(value).every((text) => text.trim()), {
      message: "Provide the alert title in English, Spanish, and Galician",
    }),
    body: i18nTextSchema.refine((value) => Object.values(value).every((text) => text.trim()), {
      message: "Provide the alert message in English, Spanish, and Galician",
    }),
    target: z.enum(["challenge", "participants"]).default("challenge"),
  })
  .strict();

export type ChallengeAlertBody = z.infer<typeof challengeAlertBody>;

export const setWinnerBody = z
  .object({
    repoId: z.number().int().positive(),
  })
  .strict();
