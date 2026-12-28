"use client";

import { useCallback, useEffect, useState } from "react";

export const LIST_SEARCH_DEBOUNCE_MS = 250;

/**
 * docs/design/ui-standard.md §3, H55: the query is mirrored to `?<param>=` so reload, Back
 * and shared links keep it.
 */
export function useListSearch(param = "q") {
  const [value, setValueState] = useState("");
  const [query, setQuery] = useState("");
  // Read after mount so server render and hydration agree.
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const initial = new URL(window.location.href).searchParams.get(param) ?? "";
    setValueState(initial);
    setQuery(initial.trim());
    setRestored(true);
  }, [param]);

  useEffect(() => {
    const id = setTimeout(() => setQuery(value.trim()), LIST_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [value]);

  useEffect(() => {
    if (!restored) return;
    const url = new URL(window.location.href);
    // R003: never write a URL that is already canonical.
    if ((url.searchParams.get(param) ?? "") === query) return;
    if (query) url.searchParams.set(param, query);
    else url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
  }, [restored, param, query]);

  const setValue = useCallback((next: string) => {
    setValueState(next);
    if (!next.trim()) setQuery("");
  }, []);

  return { value, setValue, query };
}
