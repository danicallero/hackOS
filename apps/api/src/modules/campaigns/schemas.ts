import {
  CAMPAIGN_AUDIENCE_MAX_PEOPLE,
  campaignAudienceSchema,
} from "@hackos/shared/campaign-audience";
import { CAMPAIGN_DESIGN_TEMPLATE, campaignDesignSchema } from "@hackos/shared/campaign-design";
import { CAMPAIGN_ACCOUNT_KINDS } from "@hackos/shared/campaign-mentions";
import {
  CAMPAIGN_ALT_TEXT_MAX_LENGTH,
  CAMPAIGN_POST_TEXT_MAX_LENGTH,
} from "@hackos/shared/campaign-networks";
import { CAMPAIGN_FORMAT_IDS, CAMPAIGN_RENDER_OUTPUTS } from "@hackos/shared/campaign-render";
import {
  CAMPAIGN_ASSET_KINDS,
  CAMPAIGN_ASSET_ORIGINS,
  CAMPAIGN_COMPANY_REVIEW_COMMENT_MAX_LENGTH,
  CAMPAIGN_DELIVERY_KINDS,
  CAMPAIGN_DELIVERY_MAX_ITEMS,
  CAMPAIGN_DELIVERY_STATUSES,
  CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH,
  CAMPAIGN_EMAIL_STARTS,
  CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH,
  CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS,
  CAMPAIGN_FORUM_MAX_TAGS,
  CAMPAIGN_MAX_MENTIONS,
  CAMPAIGN_MENTIONS_OF_ALL,
  CAMPAIGN_NAME_MAX_LENGTH,
  CAMPAIGN_OBJECTIVE_MAX_LENGTH,
  CAMPAIGN_PIECE_TEXT_MAX_LENGTH,
  CAMPAIGN_PLACEMENTS,
  CAMPAIGN_PUBLICATION_RISKS,
  CAMPAIGN_RENDER_STATUSES,
  CAMPAIGN_STARTERS,
  CAMPAIGN_STATUSES,
  CAMPAIGN_THREAD_TITLE_MAX_LENGTH,
} from "@hackos/shared/campaigns";
import { EMAIL_CONTENT_FORMATS, EMAIL_CONTENT_LENGTH } from "@hackos/shared/email-content";
import { isValidTimeZone } from "@hackos/shared/event-time";
import { LANGS } from "@hackos/shared/locale";
import { z } from "zod";
import { MAX_PAGE_SIZE } from "../../lib/pagination.js";

const MAX_INT4 = 2147483647;
const CONTROL_CHARACTERS = /\p{Cc}/u;

const name = z
  .string()
  .trim()
  .min(1)
  .max(CAMPAIGN_NAME_MAX_LENGTH)
  .refine((value) => !CONTROL_CHARACTERS.test(value), {
    message: "Must not contain control characters",
  });

const objective = z
  .string()
  .trim()
  .max(CAMPAIGN_OBJECTIVE_MAX_LENGTH)
  // Postgres text cannot store it.
  .refine((value) => !value.includes("\0"), { message: "Must not contain null characters" })
  .transform((value) => (value === "" ? null : value))
  .nullable();

export const campaignParams = z.object({ id: z.coerce.number().int().positive().max(MAX_INT4) });

export const campaignListQuery = z.object({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type CampaignListQuery = z.infer<typeof campaignListQuery>;

const isTrue = z.enum(["true", "false"]).transform((value) => value === "true");

export const campaignsQuery = campaignListQuery.extend({
  template: z.enum(["true", "false", "all"]).default("false"),
});
export type CampaignsQuery = z.infer<typeof campaignsQuery>;

const campaignText = z.object({ name, objective: objective.optional() }).strict();

export const createCampaignBody = campaignText.extend({ isTemplate: z.boolean().default(false) });
export type CreateCampaignInput = z.infer<typeof createCampaignBody>;

const plannedOn = z.iso.date();

export const copyCampaignBody = z
  .object({ name, isTemplate: z.boolean().default(false), plannedOn: plannedOn.optional() })
  .strict();
export type CopyCampaignInput = z.infer<typeof copyCampaignBody>;

export const starterParams = z.object({ starter: z.enum(CAMPAIGN_STARTERS) });

export const updateCampaignBody = campaignText
  .partial()
  .refine((body) => body.name !== undefined || body.objective !== undefined, {
    message: "Nothing to update",
  });
export type UpdateCampaignInput = z.infer<typeof updateCampaignBody>;

export const assetParams = campaignParams.extend({ assetId: campaignParams.shape.id });
export type AssetParams = z.infer<typeof assetParams>;

export const assetListQuery = campaignListQuery.extend({
  origin: z.enum(CAMPAIGN_ASSET_ORIGINS).optional(),
  kind: z.enum(CAMPAIGN_ASSET_KINDS).optional(),
  q: name.optional(),
});
export type AssetListQuery = z.infer<typeof assetListQuery>;

/** `<img>` and `<video>` cannot send the `X-Edition` header. */
export const assetFileQuery = z.object({ edition: z.string().optional() });

const idList = z
  .string()
  .transform((value) => [...new Set(value.split(",").map(Number))])
  .pipe(z.array(z.number().int().positive().max(MAX_INT4)));

export const assetZipQuery = z.object({ ids: idList });

/** One of the two: a search never lists everybody. */
export const audiencePeopleQuery = z.union([
  z.object({ q: z.string().trim().min(2).max(100) }).strict(),
  z.object({ ids: idList.pipe(z.array(z.number()).max(CAMPAIGN_AUDIENCE_MAX_PEOPLE)) }).strict(),
]);
export type AudiencePeopleQuery = z.infer<typeof audiencePeopleQuery>;

/**
 * Storage limits, wider than what any template takes: which names, lengths and images are
 * valid is checked against the template when the piece is rendered.
 */
const MAX_NAMES = 30;

const inputName = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/);

/** Postgres jsonb cannot store either. */
const storableText = (maxLength: number) =>
  z
    .string()
    .max(maxLength)
    .refine((value) => !value.includes("\0") && !/\p{Cs}/u.test(value), {
      message: "Must not contain null characters or broken emoji",
    });

const fieldText = storableText(CAMPAIGN_PIECE_TEXT_MAX_LENGTH);

const withinNames = (values: object) => Object.keys(values).length <= MAX_NAMES;
const tooManyNames = { message: `Must not have more than ${MAX_NAMES} names` };

const variant = z
  .object({
    fields: z
      .record(inputName, fieldText)
      .refine(withinNames, tooManyNames)
      .transform((fields) =>
        Object.fromEntries(Object.entries(fields).filter(([, text]) => text.trim() !== "")),
      )
      .default({}),
    images: z
      .record(inputName, z.number().int().positive().max(MAX_INT4))
      .refine(withinNames, tooManyNames)
      .default({}),
    companies: z.array(z.number().int().positive().max(MAX_INT4)).max(MAX_NAMES).optional(),
  })
  .strict();

const content = z
  .object({ es: variant.optional(), gl: variant.optional(), en: variant.optional() })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "Needs at least one language" });

const templateVersion = z.number().int().positive().max(MAX_INT4);

export const pieceParams = campaignParams.extend({ pieceId: campaignParams.shape.id });
export type PieceParams = z.infer<typeof pieceParams>;

export const pieceVersionParams = pieceParams.extend({ number: campaignParams.shape.id });
export type PieceVersionParams = z.infer<typeof pieceVersionParams>;

export const pieceVersionListQuery = campaignListQuery.omit({ status: true });
export type PieceVersionListQuery = z.infer<typeof pieceVersionListQuery>;

const newPiece = z
  .object({
    name,
    template: z
      .object({ id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/), version: templateVersion })
      .strict(),
    content,
    design: campaignDesignSchema.optional(),
  })
  .strict()
  .refine(({ template, design }) => (template.id === CAMPAIGN_DESIGN_TEMPLATE) === !!design, {
    message: "Goes with the design template, and only with it",
    path: ["design"],
  });
export type NewPieceInput = z.infer<typeof newPiece>;

const pieceCopy = z
  .object({
    name,
    copyFrom: z
      .object({ campaignId: campaignParams.shape.id, pieceId: campaignParams.shape.id })
      .strict(),
  })
  .strict();
export type PieceCopyInput = z.infer<typeof pieceCopy>;

export const createPieceBody = z.union([newPiece, pieceCopy]);

export const pieceOverviewQuery = campaignListQuery
  .omit({ status: true })
  .extend({ template: isTrue.default(true) });
export type PieceOverviewQuery = z.infer<typeof pieceOverviewQuery>;

export const renamePieceBody = z.object({ name }).strict();

export const savePieceVersionBody = z
  .object({
    basedOn: z.number().int().positive().max(MAX_INT4),
    templateVersion,
    content,
    design: campaignDesignSchema.optional(),
  })
  .strict();
export type SavePieceVersionInput = z.infer<typeof savePieceVersionBody>;

export const previewPieceBody = z
  .object({
    language: z.enum(LANGS),
    format: z.enum(CAMPAIGN_FORMAT_IDS),
    variant,
    design: campaignDesignSchema.optional(),
  })
  .strict();
export type PreviewPieceInput = z.infer<typeof previewPieceBody>;

export const templateParams = z.object({ templateId: z.string().max(64) });
export type TemplateParams = z.infer<typeof templateParams>;

export const templateStartQuery = z.object({
  language: z.enum(LANGS),
  day: plannedOn.optional(),
});
export type TemplateStartQuery = z.infer<typeof templateStartQuery>;

/** Images belong to a campaign, and a template is looked at before there is a piece in one. */
export const previewTemplateBody = previewPieceBody
  .omit({ variant: true })
  .extend({ fields: variant.shape.fields });
export type PreviewTemplateInput = z.infer<typeof previewTemplateBody>;

const someOf = <Value extends string>(values: readonly Value[]) =>
  z
    .array(z.enum(values))
    .min(1)
    .max(values.length)
    .transform((chosen) => [...new Set(chosen)]);

export const requestRendersBody = z
  .object({
    languages: someOf(LANGS),
    formats: someOf(CAMPAIGN_FORMAT_IDS),
    outputs: someOf(CAMPAIGN_RENDER_OUTPUTS),
  })
  .strict();
export type RequestRendersInput = z.infer<typeof requestRendersBody>;

export const renderParams = campaignParams.extend({ renderId: campaignParams.shape.id });
export type RenderParams = z.infer<typeof renderParams>;

export const renderListQuery = campaignListQuery.extend({
  status: z.enum(CAMPAIGN_RENDER_STATUSES).optional(),
  pieceId: campaignParams.shape.id.optional(),
});
export type RenderListQuery = z.infer<typeof renderListQuery>;

export const deliveryParams = campaignParams.extend({ deliveryId: campaignParams.shape.id });
export type DeliveryParams = z.infer<typeof deliveryParams>;

export const deliveryListQuery = campaignListQuery.extend({
  status: z.enum(CAMPAIGN_DELIVERY_STATUSES).optional(),
  kind: z.enum(CAMPAIGN_DELIVERY_KINDS).optional(),
  scheduled: isTrue.optional(),
});
export type DeliveryListQuery = z.infer<typeof deliveryListQuery>;

const trueFalseOrAny = z.enum(["true", "false", "any"]);
const orNull = (value: z.infer<typeof trueFalseOrAny>) =>
  value === "any" ? null : value === "true";

export const outgoingListQuery = deliveryListQuery
  .pick({ kind: true, limit: true, offset: true })
  .extend({
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    q: name.optional(),
    dated: trueFalseOrAny.default("true").transform(orNull),
    archived: isTrue.default(false),
    template: trueFalseOrAny.default("false").transform(orNull),
  });
export type OutgoingListQuery = z.infer<typeof outgoingListQuery>;

const deliveryItem = z
  .object({
    assetId: z.number().int().positive().max(MAX_INT4),
    altText: storableText(CAMPAIGN_ALT_TEXT_MAX_LENGTH).trim().optional(),
  })
  .strict()
  .transform(({ assetId, altText }) => (altText ? { assetId, altText } : { assetId }));
export type DeliveryItemInput = z.infer<typeof deliveryItem>;

const deliveryItems = z
  .array(deliveryItem)
  .max(CAMPAIGN_DELIVERY_MAX_ITEMS)
  .refine((items) => new Set(items.map(({ assetId }) => assetId)).size === items.length, {
    message: "Must not repeat a file",
  });

const revision = z.number().int().positive().max(MAX_INT4);

export const planDeliveryBody = z.object({ plannedOn: plannedOn.nullable() }).strict();
export type PlanDeliveryInput = z.infer<typeof planDeliveryBody>;

const newDelivery = z
  .object({
    kind: z.enum(CAMPAIGN_DELIVERY_KINDS),
    name,
    plannedOn: plannedOn.optional(),
    startFrom: z.enum(CAMPAIGN_EMAIL_STARTS).optional(),
    copyFrom: z
      .object({ campaignId: campaignParams.shape.id, deliveryId: campaignParams.shape.id })
      .strict()
      .optional(),
  })
  .strict();
const START_NEEDS_EMAIL = {
  message: "Only an email can start from a text",
  path: ["startFrom"],
};
const COPY_IS_WHOLE = { message: "A copy has what the original has", path: ["copyFrom"] };
const startsAsItsKind = ({ kind, startFrom }: { kind: string; startFrom?: string }) =>
  !startFrom || kind === "email";

/** #1420: on its own, without a campaign to choose. */
export const createOutgoingBody = newDelivery
  .extend({ isTemplate: z.boolean().default(false) })
  .refine(startsAsItsKind, START_NEEDS_EMAIL)
  .refine(({ copyFrom, startFrom }) => !(copyFrom && startFrom), COPY_IS_WHOLE)
  .refine(({ isTemplate, plannedOn: day }) => !(isTemplate && day), {
    message: "A template has no day",
    path: ["plannedOn"],
  });
export type CreateOutgoingInput = z.infer<typeof createOutgoingBody>;

export const createDeliveryBody = newDelivery
  .extend({ items: deliveryItems.optional() })
  .refine(startsAsItsKind, START_NEEDS_EMAIL)
  .refine(({ copyFrom, startFrom, items }) => !copyFrom || !(startFrom || items), COPY_IS_WHOLE);
export type CreateDeliveryInput = z.infer<typeof createDeliveryBody>;
export type NewDeliveryInput = Pick<CreateDeliveryInput, "kind" | "name"> &
  Partial<CreateDeliveryInput>;

/** H52: the subject of an email is a header, so a line break in it could add another one. */
const singleLine = (maxLength: number) =>
  storableText(maxLength)
    .refine((value) => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value), { message: "Must be a single line" })
    .trim();

const thread = z
  .object({
    title: singleLine(CAMPAIGN_THREAD_TITLE_MAX_LENGTH),
    tagIds: z
      .array(z.string().min(1).max(20))
      .max(CAMPAIGN_FORUM_MAX_TAGS)
      .transform((ids) => [...new Set(ids)]),
  })
  .strict();

const discordId = z.string().regex(/^\d{1,20}$/);

const mention = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all"), id: z.enum(CAMPAIGN_MENTIONS_OF_ALL) }).strict(),
  z.object({ kind: z.enum(["role", "person"]), id: discordId }).strict(),
  z
    .object({
      kind: z.enum(CAMPAIGN_ACCOUNT_KINDS),
      id: z.string().regex(/^urn:li:(person|organization):[\w-]{1,100}$/),
      name: z
        .string()
        .trim()
        .regex(/^[^[\]\p{Cc}]{1,200}$/u),
    })
    .strict(),
]);

const mentions = z
  .array(mention)
  .max(CAMPAIGN_MAX_MENTIONS)
  .refine((all) => new Set(all.map(({ kind, id }) => `${kind} ${id}`)).size === all.length, {
    message: "Each one goes once",
  });

export const accountsQuery = z
  .object({
    channelId: z.string().min(1).max(200),
    q: z.string().trim().min(1).max(500),
  })
  .strict();

export const discordPeopleQuery = z.object({ q: z.string().trim().min(1).max(100) }).strict();

const post = z
  .object({
    channelId: z.string().min(1).max(200),
    placement: z.enum(CAMPAIGN_PLACEMENTS),
    language: z.enum(LANGS),
    text: storableText(CAMPAIGN_POST_TEXT_MAX_LENGTH)
      .transform((value) => value.replaceAll("\r\n", "\n"))
      .pipe(z.string().trim()),
    thread: thread.optional(),
    mentions: mentions.default([]),
  })
  .strict();

const emailContent = z
  .object({
    subject: singleLine(CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH),
    preheader: singleLine(CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH)
      .nullable()
      .default(null)
      .transform((value) => value || null),
    format: z.enum(EMAIL_CONTENT_FORMATS),
    body: storableText(EMAIL_CONTENT_LENGTH.html),
  })
  .strict()
  .refine(({ format, body }) => body.length <= EMAIL_CONTENT_LENGTH[format], {
    message: "Too long for its format",
    path: ["body"],
  });

const languageChange = emailContent.nullable().optional();

export const updateDeliveryBody = z
  .object({
    basedOn: revision,
    name: name.optional(),
    items: deliveryItems.optional(),
    email: z
      .object({ es: languageChange, gl: languageChange, en: languageChange })
      .strict()
      .optional(),
    audience: campaignAudienceSchema.nullable().optional(),
    post: post.optional(),
  })
  .strict()
  .refine(
    ({ basedOn: _, ...change }) => Object.values(change).some((value) => value !== undefined),
    { message: "Nothing to update" },
  );
export type UpdateDeliveryInput = z.infer<typeof updateDeliveryBody>;

export const previewEmailBody = z
  .object({
    language: z.enum(LANGS),
    content: emailContent.optional(),
    items: deliveryItems.optional(),
    placeLink: z.boolean().optional(),
  })
  .strict();
export const emailStartPreviewQuery = z.object({ language: z.enum(LANGS) });
export type PreviewEmailInput = z.infer<typeof previewEmailBody>;

export const emailTestBody = z
  .object({
    to: z
      .array(z.string().trim().max(254).pipe(z.email()))
      .min(1)
      .max(CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS),
    languages: someOf(LANGS),
  })
  .strict();
export type EmailTestInput = z.infer<typeof emailTestBody>;

export const emailImageParams = z.object({ token: z.string().max(100) });

export const approveDeliveryBody = z
  .object({
    revision,
    confirmUnpublishedResult: z.boolean().optional(),
    confirmHiddenCompany: z.boolean().optional(),
  })
  .strict();
export type ApproveDeliveryInput = z.infer<typeof approveDeliveryBody>;

export const companyReviewBody = z.object({ enterpriseId: campaignParams.shape.id }).strict();
export const companyReviewParams = deliveryParams.extend({ enterpriseId: campaignParams.shape.id });
export type CompanyReviewParams = z.infer<typeof companyReviewParams>;

/** Here `id` is the company, whose representatives know nothing of campaigns. */
export const companyPostParams = deliveryParams;
export type CompanyPostParams = z.infer<typeof companyPostParams>;
export const companyPostFileParams = companyPostParams.extend({ assetId: campaignParams.shape.id });
export type CompanyPostFileParams = z.infer<typeof companyPostFileParams>;

export const decideCompanyReviewBody = z.discriminatedUnion("decision", [
  z
    .object({ revision, decision: z.literal("approved"), comment: z.undefined().optional() })
    .strict(),
  z
    .object({
      revision,
      decision: z.literal("changes_requested"),
      comment: z.string().trim().min(1).max(CAMPAIGN_COMPANY_REVIEW_COMMENT_MAX_LENGTH),
    })
    .strict(),
]);
export type DecideCompanyReviewInput = z.infer<typeof decideCompanyReviewBody>;

const recipients = z.number().int().positive().max(MAX_INT4);

export const sendDeliveryBody = z.object({ revision, recipients }).strict();
export type SendDeliveryInput = z.infer<typeof sendDeliveryBody>;

export const recipientListQuery = campaignListQuery.omit({ status: true });
export type RecipientListQuery = z.infer<typeof recipientListQuery>;

/**
 * An instant and never a local time, which can happen twice or not at all when the clocks change:
 * whoever shows the clock decides that (`wallClockToInstant`). The zone is only to show it again.
 */
export const deliverySchedule = z
  .object({
    at: z.iso.datetime({ offset: true }),
    timeZone: z
      .string()
      .max(64)
      // Node also takes offsets such as `+02:00`, which do not follow the clocks.
      .refine((value) => /^[A-Za-z]/.test(value) && isValidTimeZone(value), {
        message: "Must be an IANA time zone",
      }),
  })
  .strict();
export type DeliveryScheduleInput = z.infer<typeof deliverySchedule>;

export const scheduleSendBody = z
  .object({ revision, recipients, schedule: deliverySchedule })
  .strict();
export type ScheduleSendInput = z.infer<typeof scheduleSendBody>;

export const scheduledSendParams = deliveryParams.extend({
  scheduledSendId: campaignParams.shape.id,
});
export type ScheduledSendParams = z.infer<typeof scheduledSendParams>;

export const rescheduleSendBody = scheduleSendBody.omit({ revision: true });
export type RescheduleSendInput = z.infer<typeof rescheduleSendBody>;

export const publishDeliveryBody = z
  .object({ revision, schedule: deliverySchedule.nullable().default(null) })
  .strict();
export type PublishDeliveryInput = z.infer<typeof publishDeliveryBody>;

export const publicationParams = deliveryParams.extend({
  publicationId: campaignParams.shape.id,
});
export type PublicationParams = z.infer<typeof publicationParams>;

export const publicationListQuery = campaignListQuery.omit({ status: true });
export type PublicationListQuery = z.infer<typeof publicationListQuery>;

export const reschedulePublicationBody = z
  .object({ schedule: deliverySchedule.nullable() })
  .strict();

export const correctPublicationBody = z
  .object({
    text: post.shape.text,
    title: thread.shape.title.optional(),
    basedOn: z.number().int().positive().max(MAX_INT4).nullable(),
  })
  .strict();
export type CorrectPublicationInput = z.infer<typeof correctPublicationBody>;

export const resolvePublicationBody = z.discriminatedUnion("outcome", [
  z
    .object({
      outcome: z.literal("published"),
      url: z
        .url({ protocol: /^https$/ })
        .max(500)
        .optional(),
    })
    .strict(),
  z
    .object({
      outcome: z.literal("not_published"),
      acceptedRisk: z.enum(CAMPAIGN_PUBLICATION_RISKS).optional(),
    })
    .strict(),
]);
export type ResolvePublicationInput = z.infer<typeof resolvePublicationBody>;
