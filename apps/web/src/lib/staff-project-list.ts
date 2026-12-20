import type { SortKey } from "@/components/common/data-table";
import type { StaffProjectQuery, StaffProjectSort } from "./native-projects";

export const STAFF_PROJECT_PAGE_SIZE = 50;

const SORTABLE = new Set<StaffProjectSort>([
  "name",
  "commits",
  "pullRequests",
  "evaluation",
  "score",
]);

/** The list sorts by one column on the server; a header click chain beyond the first key is ignored. */
export function sortQuery(sort: readonly SortKey[]): Pick<StaffProjectQuery, "sort" | "dir"> {
  const [first] = sort;
  if (!first || !SORTABLE.has(first.id as StaffProjectSort)) return {};
  return { sort: first.id as StaffProjectSort, dir: first.dir };
}

export function staffProjectQuery(filters: {
  search: string;
  submission: string;
  challengeId: string;
  evaluation?: string;
  sort: readonly SortKey[];
  offset: number;
}): StaffProjectQuery {
  return {
    q: filters.search.trim() || undefined,
    submission:
      filters.submission === "draft" || filters.submission === "submitted"
        ? filters.submission
        : undefined,
    evaluation:
      filters.evaluation === "evaluated" ||
      filters.evaluation === "in_progress" ||
      filters.evaluation === "none"
        ? filters.evaluation
        : undefined,
    challengeId: filters.challengeId ? Number(filters.challengeId) : undefined,
    ...sortQuery(filters.sort),
    limit: STAFF_PROJECT_PAGE_SIZE,
    offset: filters.offset,
  };
}

export function staffProjectKey(query: StaffProjectQuery) {
  return [
    "projects",
    "management",
    "list",
    query.q ?? "",
    query.submission ?? "",
    query.challengeId ?? "",
    query.evaluation ?? "",
    query.sort ?? "",
    query.dir ?? "",
    query.offset,
  ] as const;
}
