"use client";

import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

function storageFor(kind: "session" | "local"): Storage {
  return kind === "local" ? window.localStorage : window.sessionStorage;
}

/** sessionStorage by default. `key: null` behaves like plain useState. */
export function usePersistedState<T>(
  key: string | null,
  initial: T,
  { storage = "session" }: { storage?: "session" | "local" } = {},
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => {
    if (!key || typeof window === "undefined") return initial;
    try {
      const raw = storageFor(storage).getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    if (!key) return;
    try {
      storageFor(storage).setItem(key, JSON.stringify(state));
    } catch {
      // Private mode or a full quota: the state then lives only in memory.
    }
  }, [key, state, storage]);

  return [state, setState];
}
