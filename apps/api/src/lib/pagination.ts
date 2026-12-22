import { z } from "zod";

export const MAX_PAGE_SIZE = 200;

/**
 * Older published mobile builds call without parameters, so an absent `limit` must
 * keep the unpaged response.
 */
export const optionalPageQuery = {
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  offset: z.coerce.number().int().min(0).default(0),
};

export type OptionalPage = { limit?: number | undefined; offset: number };

export const UNPAGED: OptionalPage = Object.freeze({ offset: 0 });

export function pageClause(page: OptionalPage, params: unknown[]): string {
  if (page.limit === undefined) return "";
  params.push(page.limit, page.offset);
  return `LIMIT $${params.length - 1} OFFSET $${params.length}`;
}

export function pageSlice<T>(items: T[], page: OptionalPage): T[] {
  return page.limit === undefined ? items : items.slice(page.offset, page.offset + page.limit);
}

export const idListQuery = z
  .string()
  .regex(/^\d+(,\d+){0,199}$/)
  .transform((value) => value.split(",").map(Number))
  .optional();
