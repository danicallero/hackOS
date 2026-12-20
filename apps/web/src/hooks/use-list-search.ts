"use client";

import { useCallback, useEffect, useState } from "react";

export const LIST_SEARCH_DEBOUNCE_MS = 250;

/**
 * State for a list's `SearchField` (docs/ui-standard.md §3, H55): the field
 * updates at once, `query` settles 250 ms after typing stops and is mirrored
 * to `?<param>=` so a reload, Back or a shared link keeps the search.
 * Clearing applies immediately.
 */
export function useListSearch(param = "q") {
  const [value, setValueState] = useState("");
  const [query, setQuery] = useState("");
  // The URL is read after mount so the server render and hydration agree.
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
