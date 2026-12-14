import { z } from "zod";

export const MAX_PAGE_SIZE = 200;

/**
 * Opt-in pagination for list routes that older published mobile builds call
 * without parameters. An absent `limit` keeps the previous unpaged response;
 * clients that send `limit` get one page plus `total`.
 */
export const optionalPageQuery = {
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  offset: z.coerce.number().int().min(0).default(0),
};

export type OptionalPage = { limit?: number | undefined; offset: number };

export const UNPAGED: OptionalPage = Object.freeze({ offset: 0 });

/** `LIMIT`/`OFFSET` suffix for a parameterized query; empty when unpaged. */
export function pageClause(page: OptionalPage, params: unknown[]): string {
  if (page.limit === undefined) return "";
  params.push(page.limit, page.offset);
  return `LIMIT $${params.length - 1} OFFSET $${params.length}`;
}

/** Slice an already materialized list; for sources that cannot page in SQL. */
export function pageSlice<T>(items: T[], page: OptionalPage): T[] {
  return page.limit === undefined ? items : items.slice(page.offset, page.offset + page.limit);
}

/** Comma-separated ids in a query string (`?repoIds=1,2,3`), parsed to numbers. */
export const idListQuery = z
  .string()
  .regex(/^\d+(,\d+){0,199}$/)
  .transform((value) => value.split(",").map(Number))
  .optional();
