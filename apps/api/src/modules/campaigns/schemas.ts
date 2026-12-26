import {
  CAMPAIGN_NAME_MAX_LENGTH,
  CAMPAIGN_OBJECTIVE_MAX_LENGTH,
  CAMPAIGN_STATUSES,
} from "@hackos/shared/campaigns";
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
