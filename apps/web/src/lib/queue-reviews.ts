import type { I18nText } from "@hackos/shared/questions";
import { api } from "@/lib/api";
import type { SortKey } from "@/lib/data-table";
import { API_URL } from "@/lib/env";

export interface ReviewRow {
  entryId: number;
  challengeId: number;
  challengeTitle: string;
  appliedChallenges: Array<{ id: number; title: string }>;
  repoId: number;
  repoName: string;
  roomId: number | null;
  roomName: string | null;
  roomNameI18n?: I18nText | null;
  status: "draft" | "submitted" | null;
  nota: number | null;
  judges: string[];
  updatedAt: string | null;
}

export interface ReviewStatusCounts {
  submitted: number;
  draft: number;
  none: number;
}

export interface ReviewFilters {
  queueGroupId?: string;
  challengeId?: string;
  roomId?: string;
  judgeId?: string;
  status?: string;
  q?: string;
  sort?: readonly SortKey[];
}

export const REVIEWS_PAGE_SIZE = 25;

/** Shared by the list and the CSV export so both filter alike. */
export function reviewFilterParams(filters: ReviewFilters): Record<string, string> {
  const params: Record<string, string> = {};
  for (const key of ["queueGroupId", "challengeId", "roomId", "judgeId", "status", "q"] as const) {
    const value = filters[key]?.trim();
    if (value) params[key] = value;
  }
  if (filters.sort?.length) {
    params.sort = filters.sort.map((key) => `${key.id}:${key.dir}`).join(",");
  }
  return params;
}

export const queueReviewsApi = {
  list: (filters: ReviewFilters, page: { limit: number; offset: number }, signal?: AbortSignal) =>
    api.get<{ reviews: ReviewRow[]; total: number; counts: ReviewStatusCounts }>(
      "/api/queue/reviews",
      { query: { ...reviewFilterParams(filters), ...page }, signal },
    ),
  exportHref: (filters: ReviewFilters) => {
    const qs = new URLSearchParams(reviewFilterParams(filters)).toString();
    return `${API_URL}/api/queue/reviews/export.csv${qs ? `?${qs}` : ""}`;
  },
};
