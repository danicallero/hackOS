import { CAMPAIGN_FORMAT_IDS, CAMPAIGN_RENDER_OUTPUTS } from "@hackos/shared/campaign-render";
import {
  CAMPAIGN_ASSET_KINDS,
  CAMPAIGN_ASSET_ORIGINS,
  CAMPAIGN_NAME_MAX_LENGTH,
  CAMPAIGN_OBJECTIVE_MAX_LENGTH,
  CAMPAIGN_PIECE_TEXT_MAX_LENGTH,
  CAMPAIGN_RENDER_STATUSES,
  CAMPAIGN_STATUSES,
} from "@hackos/shared/campaigns";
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

export const createCampaignBody = z.object({ name, objective: objective.optional() }).strict();
export type CreateCampaignInput = z.infer<typeof createCampaignBody>;

export const updateCampaignBody = createCampaignBody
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

export const assetZipQuery = z.object({
  ids: z
    .string()
    .transform((value) => [...new Set(value.split(",").map(Number))])
    .pipe(z.array(z.number().int().positive().max(MAX_INT4))),
});

/**
 * Storage limits, wider than what any template takes: which names, lengths and images are
 * valid is checked against the template when the piece is rendered.
 */
const MAX_NAMES = 30;

const inputName = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/);

const fieldText = z
  .string()
  .max(CAMPAIGN_PIECE_TEXT_MAX_LENGTH)
  // Postgres jsonb cannot store either.
  .refine((value) => !value.includes("\0") && !/\p{Cs}/u.test(value), {
    message: "Must not contain null characters or broken emoji",
  });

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

export const createPieceBody = z
  .object({
    name,
    template: z
      .object({ id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/), version: templateVersion })
      .strict(),
    content,
  })
  .strict();
export type CreatePieceInput = z.infer<typeof createPieceBody>;

export const renamePieceBody = z.object({ name }).strict();

export const savePieceVersionBody = z
  .object({ basedOn: z.number().int().positive().max(MAX_INT4), templateVersion, content })
  .strict();
export type SavePieceVersionInput = z.infer<typeof savePieceVersionBody>;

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
