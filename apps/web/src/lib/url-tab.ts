"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface UrlTabOptions<T extends string> {
  values: readonly T[];
  defaultValue: T;
  /** Old values stay valid deep links. */
  aliases?: Partial<Record<string, T>>;
  param?: string;
}

export function resolveUrlTab<T extends string>(
  requested: string | null,
  options: Pick<UrlTabOptions<T>, "values" | "defaultValue" | "aliases">,
): T {
  if (requested && options.values.includes(requested as T)) return requested as T;
  if (requested && options.aliases?.[requested]) return options.aliases[requested] as T;
  return options.defaultValue;
}

const inPlaceListeners = new Set<() => void>();

/**
 * Next mirrors the History API into `useSearchParams` inside a transition, which pending work can
 * hold back. Announcing the change lets `useUrlTab` commit the selection at once (H55).
 */
export function replaceUrlInPlace(target: URL): void {
  if (target.href === window.location.href) return;
  window.history.replaceState(null, "", target);
  for (const listener of inPlaceListeners) listener();
}

/**
 * An invalid value renders the default but stays in the URL, so an old bookmark remains
 * inspectable until the next selection (UX-03, H8/H55).
 */
export function useUrlTab<T extends string>({
  values,
  defaultValue,
  aliases,
  param = "tab",
}: UrlTabOptions<T>) {
  const searchParams = useSearchParams();
  const requested = searchParams.get(param);
  const valuesKey = values.join("\u0000");
  const resolved = resolveUrlTab(requested, { values, defaultValue, aliases });

  // Local state commits the selection before Next synchronizes useSearchParams.
  const [tab, setTabState] = useState<T>(resolved);
  // Adjusted during render: an effect would add a tick that reopens the race.
  const [trackedResolved, setTrackedResolved] = useState(resolved);
  if (resolved !== trackedResolved) {
    setTrackedResolved(resolved);
    setTabState(resolved);
  }

  useEffect(() => {
    const follow = () => {
      const next = new URLSearchParams(window.location.search).get(param);
      setTabState(
        resolveUrlTab(next, { values: valuesKey.split("\u0000") as T[], defaultValue, aliases }),
      );
    };
    inPlaceListeners.add(follow);
    return () => {
      inPlaceListeners.delete(follow);
    };
  }, [valuesKey, defaultValue, aliases, param]);

  const setTab = useCallback(
    (next: string) => {
      if (!valuesKey.split("\u0000").includes(next)) return;
      setTabState(next as T);
      const url = new URL(window.location.href);
      if (url.searchParams.get(param) === next) return;
      url.searchParams.set(param, next);
      // router navigation would request a new server payload just to sync the query (H55).
      window.history.replaceState(null, "", url);
    },
    [valuesKey, param],
  );

  // H55
  const hrefFor = useCallback(
    (next: T) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set(param, next);
      return `?${params}`;
    },
    [searchParams, param],
  );

  const navItem = (value: T, label: string) => ({
    href: hrefFor(value),
    label,
    current: tab === value,
  });

  return { tab, setTab, requested, hrefFor, navItem };
}
