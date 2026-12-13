import { libraryDeletionsSchema } from "@hackos/shared/forms";
import { z } from "zod";
import { optionalPageQuery } from "../../lib/pagination.js";
import { responseFilterShape, responseSortShape } from "./response-list-query.js";

/**
 * Zod schemas for the applications module (H11-H15, H27, H56).
 *
 * The application `template` is a form schema: an ordered array of field
 * definitions the client renders dynamically. Response values are keyed by
 * `field.key`. i18n labels carry en/es/gl per plan/07 §2.
 */

export * from "@hackos/shared/forms";

import { fieldsReferenceKnownSections, sectionsSchema, templateSchema } from "@hackos/shared/forms";

const timestampCoerce = z.union([z.string(), z.null()]).optional();

/** H16: photo-list fields upload through project storage; applications have no such route. */
const noImagesFields = (template: { kind: string; project_description?: boolean }[] | undefined) =>
  !template?.some((field) => field.kind === "images" || field.project_description);
const NO_IMAGES_MESSAGE =
  "image and project-description fields are only available in the project form";

export const createApplicationSchema = z
  .object({
    name: z.string().min(1),
    template: templateSchema,
    sections: sectionsSchema.default([]),
    description: z.string().nullish(),
    open_at: timestampCoerce,
    close_at: timestampCoerce,
    capacity: z.number().int().positive().nullish(),
    confirmation_window_hours: z.number().int().positive().default(168),
    ask_shirt_size: z.boolean().default(false),
    ask_food_intolerances: z.boolean().default(false),
    waitlist_enabled: z.boolean().default(false),
    attendance_kind: z.enum(["participant", "mentor", "staff"]).default("participant"),
    // H8/H11: roles granted alongside ticket issuance on confirmation.
    // Omitted/null grants nothing.
    grants_role_ids: z.array(z.number().int().positive()).nullish(),
  })
  .strict()
  .refine((b) => fieldsReferenceKnownSections(b.template, b.sections), {
    message: "every field's section_key or after_section_key must reference a defined section",
    path: ["template"],
  })
  .refine((b) => noImagesFields(b.template), { message: NO_IMAGES_MESSAGE, path: ["template"] });

export const updateApplicationSchema = z
  .object({
    name: z.string().min(1).optional(),
    template: templateSchema.optional(),
    sections: sectionsSchema.optional(),
    description: z.string().nullish(),
    open_at: timestampCoerce,
    close_at: timestampCoerce,
    capacity: z.number().int().positive().nullish(),
    confirmation_window_hours: z.number().int().positive().optional(),
    ask_shirt_size: z.boolean().optional(),
    ask_food_intolerances: z.boolean().optional(),
    waitlist_enabled: z.boolean().optional(),
    attendance_kind: z.enum(["participant", "mentor", "staff"]).optional(),
    /** Answer keys hidden in the standard review view (H13); reviewers can still show everything. */
    review_hidden_fields: z.array(z.string().min(1).max(200)).max(500).optional(),
    // Omitted = leave the form's role grants unchanged; explicit [] clears
    // every grant; a non-empty array replaces the full set (H8/H11).
    grants_role_ids: z.array(z.number().int().positive()).nullish(),
    /** Explicit builder key renames, used to carry existing answers forward (H11, H12). */
    library_deletions: libraryDeletionsSchema.optional(),
    field_renames: z.array(z.object({ from: z.string().min(1), to: z.string().min(1) })).optional(),
  })
  .strict()
  .refine(
    // Only checkable when both sides of the PATCH are present together — a
    // partial update touching just one of template/sections can't be
    // validated against the other half without the current DB row.
    (b) =>
      b.template === undefined ||
      b.sections === undefined ||
      fieldsReferenceKnownSections(b.template, b.sections),
    {
      message: "every field's section_key or after_section_key must reference a defined section",
      path: ["template"],
    },
  )
  .refine((b) => noImagesFields(b.template), { message: NO_IMAGES_MESSAGE, path: ["template"] });

export const idParamSchema = z.object({ id: z.coerce.number().int().positive() });
export const uploadQuerySchema = z.object({
  /** Present only when staff correct an existing response. */
  responseId: z.coerce.number().int().positive().optional(),
});
export const responseIdParamSchema = z.object({
  responseId: z.coerce.number().int().positive(),
});

/** Draft save: free-form response object, validated against the template only at submit. */
export const saveDraftSchema = z.object({
  responses: z.record(z.string(), z.unknown()).default({}),
});

export const submitSchema = z.object({
  responses: z.record(z.string(), z.unknown()).optional(),
  food_intolerances: z.array(z.number().int().positive()).default([]),
  food_intolerance_notes: z.string().nullish(),
  shirt_size: z.string().min(1).nullish(),
  /** H12: the applicant saw that this form is a waitlist and chose to join it. */
  waitlist_ack: z.boolean().default(false),
});

export const reviewUpsertSchema = z.object({
  edit_session_id: z.string().uuid().optional(),
  score: z.number().int().min(0).max(5).nullish(),
  notes: z.string().nullish(),
});

export const staffNotesSchema = z.object({ staff_notes: z.string().nullish() });

/** H14: a rejection may instead return the response as a draft when sent. */
const returnToDraftFlag = z.boolean().default(false);

export const decisionWaveSchema = z.number().int().positive().max(2147483647);

export const decideSchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
  return_to_draft: returnToDraftFlag,
  wave: decisionWaveSchema.optional(),
});

/** H14: optional destination wave for a reserve-list decision. */
export const waitlistSchema = z.preprocess(
  (body) => body ?? {},
  z.object({ wave: decisionWaveSchema.optional() }),
);

/** H14: optional reason for an unsent internal rejection; null/blank clears it. */
export const rejectionReasonSchema = z.object({
  reason: z.string().trim().max(1000).nullish(),
});

export const sendDecisionsSchema = z.object({
  wave: decisionWaveSchema.optional(),
  include_accepted: z.boolean().default(true),
  include_rejected: z.boolean().default(false),
  include_waitlisted: z.boolean().default(false),
});

export const confirmTokenSchema = z.object({ token: z.string().min(1) });

/**
 * Email-link confirm response (H15, issue #369). `wallet_token` is scoped to
 * this user's entrance pass and expires; it is never a session credential.
 */
export const confirmByEmailResponseSchema = z.object({
  status: z.string(),
  already_confirmed: z.boolean(),
  ticket_token: z.string(),
  user_id: z.number().int(),
  masked_email: z.string(),
  holder_name: z.string(),
  // Keep the historical string contract for the already-published client:
  // a form whose confirmed roles grant no event access returns an empty
  // string instead of changing the field type to null.
  wallet_token: z.string(),
  wallet_token_expires_at: z.string(),
});

export const listResponsesQuerySchema = z.object({
  ...responseFilterShape,
  ...responseSortShape,
  ...optionalPageQuery,
});

export const responseCountsQuerySchema = z.object({
  ...responseFilterShape,
  facets: z
    .string()
    .optional()
    .transform((raw) => (raw ? [...new Set(raw.split(",").filter(Boolean))] : [])),
});

export const responseIdsQuerySchema = z.object({ ...responseFilterShape, ...responseSortShape });

// ── batch operations ─────────────────────────────────────────────────────────

export const batchIdsSchema = z.object({
  response_ids: z
    .array(z.number().int().positive())
    .min(1)
    .max(100)
    // A repeated id would run the same transition (and email) twice (H14).
    .refine((ids) => new Set(ids).size === ids.length, "response_ids must be unique"),
});

export const batchDecideSchema = batchIdsSchema.extend({
  decision: z.enum(["accepted", "rejected"]),
  return_to_draft: returnToDraftFlag,
  wave: decisionWaveSchema.optional(),
});

export const batchWaitlistSchema = batchIdsSchema.extend({ wave: decisionWaveSchema.optional() });

export const batchSendDecisionsSchema = batchIdsSchema.extend({
  wave: decisionWaveSchema.optional(),
});

export const batchRevertDecisionSchema = batchIdsSchema.extend({
  decision: z.enum(["accepted", "rejected", "review"]),
  return_to_draft: returnToDraftFlag,
});

export const revertDecisionSchema = z.object({
  decision: z.enum(["accepted", "rejected", "review"]),
  return_to_draft: returnToDraftFlag,
});

/** H12/H14: return one response to its owner for revision. */
export const returnToDraftSchema = z.object({
  /** Applies only to this returned draft, never reopens the whole form. */
  allow_resubmit_after_close: z.boolean().default(false),
  /** On the next valid submit, send a fresh acceptance + confirmation link. */
  auto_accept_on_resubmit: z.boolean().default(false),
});

export const batchReturnToDraftSchema = batchIdsSchema.extend(returnToDraftSchema.shape);

/** H10: let one existing account submit one form outside its window. */
export const lateGrantSchema = z.object({
  /** On submit, send the acceptance and confirmation link without review. */
  auto_accept: z.boolean().default(false),
  expires_at: z.iso.datetime({ offset: true }).nullable().default(null),
});

export const lateGrantParamsSchema = idParamSchema.extend({
  userId: z.coerce.number().int().positive(),
});

export const lateGrantCandidatesQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
});
