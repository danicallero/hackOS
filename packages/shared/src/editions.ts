/**
 * People and catalogs are global; event data belongs to an edition
 * (docs/multi-edition-plan.md).
 */

export const EDITION_HEADER = "x-edition";

/** Must match the database CHECK on `editions.event_key`. Keys are never renamed. */
export const EDITION_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const EDITION_STATUSES = ["draft", "active", "closed"] as const;
export type EditionStatus = (typeof EDITION_STATUSES)[number];

export const EDITION_CLOSED_CODE = "edition_closed";

export interface EditionSummary {
  eventKey: string;
  name: string;
  status: EditionStatus;
  startsAt: string | null;
  endsAt: string | null;
  isCurrent: boolean;
}

export interface AdminEditionSummary extends EditionSummary {
  deletable: boolean;
}

export interface MyEditionsResponse {
  current: string;
  editions: EditionSummary[];
}

/** Show the edition selector only when there is something to choose. */
export function shouldShowEditionSelector(editions: readonly EditionSummary[]): boolean {
  return editions.length > 1;
}
