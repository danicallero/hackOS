import { i18nTextSchema } from "@hackos/shared/questions";
import { z } from "zod";
import { publicActivitySchema } from "../logistics/schemas.js";

/** Schemas for enterprise (sponsor) management (H43-H45). */

export const enterpriseIdParam = z.object({ id: z.coerce.number().int().positive() });

export const visibilityEnum = z.enum(["visible", "hidden"]);

/** H45: public label of a company; `priority` tiers span both kinds. */
export const enterpriseKindEnum = z.enum(["sponsor", "collaborator"]);

export const publicSponsorsQuery = z.object({ kind: enterpriseKindEnum.optional() });

export const createEnterpriseBody = z
  .object({
    name: z.string().min(1),
    website: z.string().url().nullish(),
    logoUrl: z.string().url().nullish(),
    logoNegativeUrl: z.string().url().nullish(),
    description: z.string().nullish(),
    descriptionI18n: i18nTextSchema.nullish(), // per-language description; description mirrors it
    priority: z.number().int().positive().nullish(),
    kind: enterpriseKindEnum.default("sponsor"),
    visibility: visibilityEnum.default("hidden"),
    availableFrom: z.coerce.date().nullish(),
  })
  .strict();

/**
 * Superset patch. Admins may set every field; owners are limited to their
 * profile (website/logos/description and its translations) — enforced in the route by rejecting
 * the admin-only keys below.
 */
export const updateEnterpriseBody = z
  .object({
    name: z.string().min(1).optional(),
    website: z.string().url().nullish(),
    logoUrl: z.string().url().nullish(),
    logoNegativeUrl: z.string().url().nullish(),
    description: z.string().nullish(),
    descriptionI18n: i18nTextSchema.nullish(), // per-language description; description mirrors it
    priority: z.number().int().positive().nullish(),
    kind: enterpriseKindEnum.optional(),
    visibility: visibilityEnum.optional(),
    availableFrom: z.coerce.date().nullish(),
    // H43: the most representatives the company may have; null is unlimited.
    representativeLimit: z.number().int().positive().nullish(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: "no fields to update" });

export const OWNER_EDITABLE_KEYS = [
  "website",
  "logoUrl",
  "logoNegativeUrl",
  "description",
  "descriptionI18n",
] as const;

/** Admin bulk visibility flip from the enterprises list (H45). */
export const bulkVisibilityBody = z
  .object({
    ids: z.array(z.number().int().positive()).min(1),
    visible: z.boolean(),
  })
  .strict();

export type BulkVisibilityBody = z.infer<typeof bulkVisibilityBody>;

/**
 * H45: manual order of one priority tier, first id shown first. With `priority`
 * the ids are the target tier's final order and any enterprise from another
 * tier is moved into it (drag and drop between tiers).
 */
export const reorderEnterprisesBody = z
  .object({
    ids: z.array(z.number().int().positive()).min(1).max(200),
    priority: z.number().int().positive().optional(),
  })
  .strict()
  .refine((b) => new Set(b.ids).size === b.ids.length, {
    message: "ids must not repeat an enterprise",
  })
  .refine((b) => b.priority !== undefined || b.ids.length >= 2, {
    message: "ids needs at least two entries without a target priority",
  });

/** M4: affiliate a user with an enterprise. */
export const addMemberBody = z.object({ userId: z.number().int().positive() }).strict();

export const memberParams = z.object({
  id: z.coerce.number().int().positive(),
  userId: z.coerce.number().int().positive(),
});

/** DELTA(Hxx): add a user to an enterprise's judge roster (`enterprise_judges`). */
export const addJudgeBody = z.object({ userId: z.number().int().positive() }).strict();

export const judgeParams = z.object({
  id: z.coerce.number().int().positive(),
  userId: z.coerce.number().int().positive(),
});

const LOGO_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/gif",
] as const;

export const CONTENT_TYPE_EXT: Record<(typeof LOGO_CONTENT_TYPES)[number], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/gif": "gif",
};

export type EnterpriseKind = z.infer<typeof enterpriseKindEnum>;
export type CreateEnterpriseBody = z.infer<typeof createEnterpriseBody>;
export type UpdateEnterpriseBody = z.infer<typeof updateEnterpriseBody>;

/**
 * H58: sponsor-only FAQ — an ordered list of admin-authored items, each
 * either a question/answer pair (`kind: 'qa'`) or a free-form text block
 * (`kind: 'text'`), trilingual like challenge text. Saved wholesale, same
 * shape as `challenges.prizes`/`judging_panel_criteria`.
 */
const i18nText = z.object({ en: z.string(), es: z.string(), gl: z.string() });

export const faqItem = z.object({
  kind: z.enum(["qa", "text"]),
  heading: i18nText,
  body: i18nText,
});

export const sponsorFaqBody = z
  .object({
    items: z.array(faqItem).max(100),
  })
  .strict();

export type FaqItem = z.infer<typeof faqItem>;

/**
 * #935 sponsor stand tags. NFC UIDs use the badge encoding (docs/mobile/nfc.md):
 * separators are dropped and hex is uppercased before the 7-byte check. A QR
 * tag carries no input; the server generates its printable token.
 */
/** Optional staff label: trimmed, empty clears it, ≤40 characters, no control characters. */
export const standTagLabel = z
  .string()
  .max(80)
  .transform((value) => value.trim())
  .refine((value) => [...value].length <= 40, { message: "At most 40 characters" })
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point.
  .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), {
    message: "Control characters are not allowed",
  })
  .transform((value) => (value === "" ? null : value))
  .nullable();

export const standTagBody = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("nfc"),
      uid: z
        .string()
        .max(40)
        .transform((value) => value.replace(/[:\s-]/g, "").toUpperCase())
        .refine((value) => /^[0-9A-F]{14}$/.test(value), {
          message: "Must be a 7-byte NFC UID in hexadecimal",
        }),
      label: standTagLabel.optional(),
    })
    .strict(),
  z.object({ kind: z.literal("qr"), label: standTagLabel.optional() }).strict(),
]);

export const standTagLabelBody = z.object({ label: standTagLabel }).strict();

export const standTagParams = z.object({
  id: z.coerce.number().int().positive(),
  tagId: z.coerce.number().int().positive(),
});

/** #935: staff turn an enterprise's stand scanning on or off. */
export const standScannableBody = z.object({ scannable: z.boolean() }).strict();

/** H44: a company's page for signed-in attendees (mobile company screen). */
export const enterpriseProfileResponse = z.object({
  id: z.number().int(),
  name: z.string(),
  logoUrl: z.string().nullable(),
  logoNegativeUrl: z.string().nullable(),
  website: z.string().nullable(),
  description: z.string().nullable(),
  /** H44: per-language description (es/gl/en, non-empty only); empty when only `description` is set. */
  descriptionTranslations: z.record(z.string(), z.string()),
  representatives: z.array(
    z.object({
      userId: z.number().int(),
      name: z.string(),
      firstName: z.string(),
      surname: z.string().nullable(),
      avatarUrl: z.string().nullable(),
    }),
  ),
  challenges: z.array(
    z.object({ id: z.number().int(), title: z.string(), summary: z.string().nullable() }),
  ),
  activities: z.array(publicActivitySchema),
});
