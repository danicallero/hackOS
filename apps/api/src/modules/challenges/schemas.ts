import { i18nTextSchema, questionnaireSchema } from "@hackos/shared/questions";
import { z } from "zod";
import { visibilityEnum } from "../sponsors/schemas.js";

/** H44 */

export const challengeIdParam = z.object({ id: z.coerce.number().int().positive() });

export const challengeVersionParam = challengeIdParam.extend({
  versionId: z.coerce.number().int().positive(),
});

const prizeSchema = z.object({
  name: z.string().min(1),
  link: z.string().url().nullish(),
});

/** Editable after reveal because notes are never public. */
const notes = z.string().max(5000);

/**
 * The panel is validated against the shared question catalog and locked after the first submitted
 * evaluation or completed queue entry.
 */
export const updateChallengeBody = z
  .object({
    title: z.string().min(1).optional(),
    titleI18n: i18nTextSchema.optional(),
    description: z.string().optional(),
    descriptionI18n: i18nTextSchema.nullish(),
    criteria: z.string().nullable().optional(),
    criteriaI18n: i18nTextSchema.nullish(),
    prizes: z.array(prizeSchema).nullable().optional(),
    observations: notes.optional(),
    judgingPanelCriteria: questionnaireSchema.optional(),
    targetSeconds: z.number().int().min(30).max(7200).nullable().optional(),
    maxInWaitingArea: z.number().int().min(0).nullable().optional(),
    mandatory: z.boolean().optional(),
    visibility: visibilityEnum.optional(),
    availableFrom: z.coerce.date().nullish(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: "no fields to update" });

export type UpdateChallengeBody = z.infer<typeof updateChallengeBody>;

/**
 * Frozen for sponsor owners after reveal. Presentation time is judging configuration, so it stays
 * sponsor-editable.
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

/** H43/H44: starts as draft and hidden. */
export const createChallengeBody = z
  .object({
    enterpriseId: z.number().int().positive(),
    // H44: omitted means named after the enterprise, for its representatives to rename.
    title: z.string().min(1).optional(),
    titleI18n: i18nTextSchema.optional(),
    description: z.string().optional(),
    descriptionI18n: i18nTextSchema.nullish(),
    criteria: z.string().nullable().optional(),
    criteriaI18n: i18nTextSchema.nullish(),
    prizes: z.array(prizeSchema).nullable().optional(),
    observations: notes.optional(),
    judgingPanelCriteria: questionnaireSchema.optional(),
    targetSeconds: z.number().int().min(30).max(7200).nullable().optional(),
    maxInWaitingArea: z.number().int().min(0).nullable().optional(),
    mandatory: z.boolean().optional(),
    availableFrom: z.coerce.date().nullish(),
  })
  .strict();

export type CreateChallengeBody = z.infer<typeof createChallengeBody>;

/** H45: omit `availableFrom` (or null) to reveal immediately. */
export const publishChallengeBody = z
  .object({
    availableFrom: z.coerce.date().nullish(),
  })
  .strict();

export type PublishChallengeBody = z.infer<typeof publishChallengeBody>;

/** H45 */
export const bulkVisibilityBody = z
  .object({
    ids: z.array(z.number().int().positive()).min(1),
    visible: z.boolean(),
  })
  .strict();

export type BulkVisibilityBody = z.infer<typeof bulkVisibilityBody>;

/** H46: rank is open-ended, not a fixed top-3. */
export const winnerRankParam = z.object({
  id: z.coerce.number().int().positive(),
  rank: z.coerce.number().int().min(1),
});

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
