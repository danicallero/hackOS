import type { SortKey } from "@/components/common/data-table";
import { api } from "@/lib/api";
import type { ResponseRow } from "@/lib/applications";

// H13/H14: the review tables read one page at a time; filtering, sorting and
// counting happen in the API over the whole filtered set.

export const RESPONSES_PAGE_SIZE = 50;

/** Table column id to the API's `sort` field. */
export const SORT_FIELD_BY_COLUMN: Record<string, string> = {
  applicant: "name",
  status: "status",
  score: "avg_score",
  submitted: "submitted_at",
  communicated: "decision_sent_at",
  deadline: "confirmation_expires_at",
};

export interface ResponseQuery {
  /** The workspace's statuses, narrowed by the status filter when it has a selection. */
  statuses: string[];
  wave: number | null;
  search: string;
  myReview: string[];
  dietary: string[];
  answers: Record<string, string[]>;
  sort: SortKey | null;
  score?: { op: "gt" | "lt" | "eq"; value: number };
}

/** Query string for the list, ids and counts routes; `{}` entries are left out. */
export function responseQueryString(
  query: ResponseQuery,
  extra: Record<string, string | number | undefined> = {},
  { sorted = true }: { sorted?: boolean } = {},
): string {
  const params = new URLSearchParams();
  if (query.statuses.length > 0) params.set("statuses", query.statuses.join(","));
  if (query.wave !== null) params.set("wave", String(query.wave));
  const search = query.search.trim();
  if (search) {
    params.set("search", search);
    params.set("include_review_notes", "true");
  }
  if (query.myReview.length > 0) params.set("my_review", query.myReview.join(","));
  if (query.dietary.length > 0) params.set("dietary", query.dietary.join(","));
  const answers = Object.fromEntries(
    Object.entries(query.answers).filter(([, values]) => values.length > 0),
  );
  if (Object.keys(answers).length > 0) params.set("answers", JSON.stringify(answers));
  if (query.score) {
    params.set("score_op", query.score.op);
    params.set("score", String(query.score.value));
  }
  const field = query.sort ? SORT_FIELD_BY_COLUMN[query.sort.id] : undefined;
  if (sorted && query.sort && field) {
    params.set("sort", field);
    params.set("dir", query.sort.dir);
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}

export interface ResponsePage {
  responses: ResponseRow[];
  active_decision_wave: number;
  total: number;
}

export async function listResponsePage(
  applicationId: number,
  query: ResponseQuery,
  offset: number,
  signal?: AbortSignal,
): Promise<ResponsePage> {
  const page = await api.get<Omit<ResponsePage, "total"> & { total?: number }>(
    `/api/applications/${applicationId}/responses?${responseQueryString(query, {
      limit: RESPONSES_PAGE_SIZE,
      offset,
    })}`,
    { signal },
  );
  return { ...page, total: page.total ?? page.responses.length };
}

export interface ResponseCounts {
  active_decision_wave: number;
  total: number;
  statuses: Record<string, number>;
  waves: { wave: number; count: number }[];
  facets: Record<string, Record<string, number>>;
}

export function getResponseCounts(
  applicationId: number,
  query: ResponseQuery,
  facets: string[],
  signal?: AbortSignal,
): Promise<ResponseCounts> {
  return api.get<ResponseCounts>(
    `/api/applications/${applicationId}/responses/counts?${responseQueryString(query, {
      facets: facets.join(",") || undefined,
    })}`,
    { signal },
  );
}

/** Every id of the filtered set, in the table's sort order. */
export async function getResponseIds(
  applicationId: number,
  query: ResponseQuery,
  signal?: AbortSignal,
): Promise<number[]> {
  const { ids } = await api.get<{ ids: number[] }>(
    `/api/applications/${applicationId}/responses/ids?${responseQueryString(query)}`,
    { signal },
  );
  return ids;
}

/** Keeps the selection of other pages while a page's checkboxes change (H14). */
export function mergePageSelection(
  current: ReadonlySet<string>,
  pageIds: readonly string[],
  next: ReadonlySet<string>,
): Set<string> {
  const onPage = new Set(pageIds);
  const merged = new Set([...current].filter((id) => !onPage.has(id)));
  for (const id of pageIds) if (next.has(id)) merged.add(id);
  return merged;
}

/** Selected ids in the table's order, ids outside the filtered set last. */
export function orderSelection(selected: readonly number[], order: readonly number[]): number[] {
  const position = new Map(order.map((id, index) => [id, index]));
  return [...selected].sort(
    (a, b) =>
      (position.get(a) ?? Number.POSITIVE_INFINITY) - (position.get(b) ?? Number.POSITIVE_INFINITY),
  );
}

export function hasActiveResponseFilters(
  query: Pick<ResponseQuery, "search" | "myReview" | "dietary" | "answers">,
  statusFilter: readonly string[],
): boolean {
  return (
    statusFilter.length > 0 ||
    query.myReview.length > 0 ||
    query.search.trim().length > 0 ||
    query.dietary.length > 0 ||
    Object.values(query.answers).some((values) => values.length > 0)
  );
}

/** Rows by id, in the list shape; ids outside the caller's reach are simply absent. */
export async function fetchRowsByIds(
  applicationId: number,
  ids: readonly number[],
  signal?: AbortSignal,
): Promise<ResponseRow[]> {
  const rows: ResponseRow[] = [];
  for (let start = 0; start < ids.length; start += 100) {
    const page = await api.get<{ responses: ResponseRow[] }>(
      `/api/applications/${applicationId}/responses?${new URLSearchParams({
        ids: ids.slice(start, start + 100).join(","),
        limit: "100",
      })}`,
      { signal },
    );
    rows.push(...page.responses);
  }
  return rows;
}
