// H13, H14: the review tab filters, sorts and pages on the API, so the stub must too.
interface Row {
  id: number;
  status: string;
  name?: string;
  email?: string;
  decision_wave?: number | null;
  reviews?: { author_id?: number; score?: number | string | null; notes?: string | null }[];
  food_intolerances?: unknown[];
  food_intolerance_notes?: string | null;
  shirt_size?: unknown;
  responses?: Record<string, unknown>;
  avg_score?: number | string | null;
  review_count?: number;
  submitted_at?: string | null;
  decision_sent_at?: string | null;
  confirmation_expires_at?: string | null;
}

function answerValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(answerValues);
  if (value == null || value === "") return [];
  if (typeof value === "object") {
    const place = value as Record<string, unknown>;
    return [
      [place.city, place.province, place.country]
        .filter((part) => typeof part === "string" && part.trim())
        .join(", "),
    ].filter(Boolean);
  }
  return [String(value)];
}

const facetValues = (row: Row, key: string) =>
  answerValues(
    key === "food_intolerances"
      ? row.food_intolerances
      : key === "shirt_size"
        ? row.shirt_size
        : row.responses?.[key],
  );

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function matches(row: Row, params: URLSearchParams, meId: number): boolean {
  const statuses = params.get("statuses")?.split(",");
  if (statuses && !statuses.includes(row.status)) return false;
  const ids = params.get("ids")?.split(",").map(Number);
  if (ids && !ids.includes(row.id)) return false;
  const wave = params.get("wave");
  if (wave && (row.decision_wave ?? 1) !== Number(wave)) return false;
  const search = params.get("search")?.trim();
  if (search) {
    const haystack = fold(
      [row.name, row.email, ...(row.reviews ?? []).map((r) => r.notes)].join(" "),
    );
    if (!search.split(/\s+/).every((token) => haystack.includes(fold(token)))) return false;
  }
  const mine = params.get("my_review")?.split(",");
  if (mine && mine.length < 2) {
    const reviewed = (row.reviews ?? []).some((r) => r.author_id === meId && r.score != null);
    if (reviewed !== (mine[0] === "reviewed")) return false;
  }
  const dietary = params.get("dietary")?.split(",");
  if (dietary && dietary.length < 2) {
    const has =
      (row.food_intolerances?.length ?? 0) > 0 || Boolean(row.food_intolerance_notes?.trim());
    if (has !== (dietary[0] === "yes")) return false;
  }
  const answers = JSON.parse(params.get("answers") ?? "{}") as Record<string, string[]>;
  for (const [key, values] of Object.entries(answers)) {
    if (values.length > 0 && !facetValues(row, key).some((value) => values.includes(value))) {
      return false;
    }
  }
  const op = params.get("score_op");
  if (op) {
    const score =
      row.avg_score == null || row.avg_score === "" ? Number.NaN : Number(row.avg_score);
    const threshold = Number(params.get("score"));
    if (
      !(op === "gt" ? score > threshold : op === "lt" ? score < threshold : score === threshold)
    ) {
      return false;
    }
  }
  return true;
}

function sortValue(row: Row, field: string): string | number {
  switch (field) {
    case "name":
      return fold(row.name ?? row.email ?? "");
    case "avg_score":
      return Number(row.avg_score ?? -1);
    case "review_count":
      return row.review_count ?? 0;
    case "submitted_at":
    case "decision_sent_at":
    case "confirmation_expires_at":
      return row[field] ?? "";
    case "status":
      return row.status;
    default:
      return row.id;
  }
}

/** Null when `url` is not a responses route. */
export function responsesApiJson(
  url: URL,
  rows: Row[],
  { meId = 7, activeWave = 1 }: { meId?: number; activeWave?: number } = {},
): unknown | null {
  const base = "/api/applications/1/responses";
  if (![base, `${base}/counts`, `${base}/ids`].includes(url.pathname)) return null;
  const params = url.searchParams;
  const found = rows.filter((row) => matches(row, params, meId));
  const sort = params.get("sort");
  const dir = params.get("dir") === "desc" ? -1 : 1;
  const ordered = [...found].sort((a, b) => {
    if (sort) {
      const av = sortValue(a, sort);
      const bv = sortValue(b, sort);
      if (av < bv) return -dir;
      if (av > bv) return dir;
    }
    return a.id - b.id;
  });
  if (url.pathname.endsWith("/ids")) {
    return { ids: ordered.map((row) => row.id), total: ordered.length };
  }
  if (url.pathname.endsWith("/counts")) {
    const statuses: Record<string, number> = {};
    for (const row of found) statuses[row.status] = (statuses[row.status] ?? 0) + 1;
    const facets: Record<string, Record<string, number>> = {};
    for (const key of params.get("facets")?.split(",").filter(Boolean) ?? []) {
      facets[key] = {};
      for (const row of found) {
        for (const value of new Set(facetValues(row, key))) {
          facets[key][value] = (facets[key][value] ?? 0) + 1;
        }
      }
    }
    const waves = new Map<number, number>();
    for (const row of rows) {
      if (["accepted_internal", "rejected_internal", "waitlist_internal"].includes(row.status)) {
        const wave = row.decision_wave ?? 1;
        waves.set(wave, (waves.get(wave) ?? 0) + 1);
      }
    }
    return {
      active_decision_wave: activeWave,
      total: found.length,
      statuses,
      waves: [...waves].sort((a, b) => a[0] - b[0]).map(([wave, count]) => ({ wave, count })),
      facets,
    };
  }
  const limit = params.get("limit") ? Number(params.get("limit")) : undefined;
  const offset = Number(params.get("offset") ?? 0);
  const page = limit === undefined ? ordered : ordered.slice(offset, offset + limit);
  return limit === undefined
    ? { responses: page, active_decision_wave: activeWave }
    : { responses: page, active_decision_wave: activeWave, total: ordered.length };
}
