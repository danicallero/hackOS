import { useMemo, useState } from "react";

/** H13: multiselect membership is exact; false and zero are real answers. */
export function answerValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(answerValues);
  if (value == null || value === "") return [];
  if (typeof value === "object") {
    const location = value as Record<string, unknown>;
    return [
      [location.city, location.province, location.country]
        .filter((part) => typeof part === "string" && part.trim())
        .join(", "),
    ].filter(Boolean);
  }
  return [String(value)];
}

export type ScoreComparison = "gt" | "lt" | "eq";

/**
 * Review, outbox and sent decisions are one pipeline: a search or an answer
 * filter (say, one university) set in one tab stays when moving to the next.
 * Status and "your review" stay per tab because each tab holds other statuses.
 */
export function useSharedResponseFilters() {
  const [search, setSearch] = useState("");
  const [answerFilters, setAnswerFilters] = useState<Record<string, string[]>>({});
  const [dietaryFilter, setDietaryFilter] = useState<string[]>([]);
  return useMemo(
    () => ({ search, setSearch, answerFilters, setAnswerFilters, dietaryFilter, setDietaryFilter }),
    [search, answerFilters, dietaryFilter],
  );
}

export type SharedResponseFilters = ReturnType<typeof useSharedResponseFilters>;
