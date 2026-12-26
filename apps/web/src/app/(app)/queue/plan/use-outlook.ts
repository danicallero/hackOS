"use client";

import type { DayInput, Outlook } from "@hackos/shared/judging-day";
import { useEffect, useRef, useState } from "react";

/** Typing a number of two digits is one change. */
const SETTLES_MS = 250;

export interface PlanOutlook {
  status: "working" | "ready" | "failed";
  /** One for each plan. While working, the last ones. */
  plans: Outlook[];
}

/** When the judging ends in each plan, played in a worker on every change. */
export function useOutlook(inputs: DayInput[]): PlanOutlook {
  const [done, setDone] = useState<{ key: string; plans: Outlook[] | null } | null>(null);
  const last = useRef<Outlook[]>([]);
  // It is what the worker gets, so nothing it reads can be left out of the comparison.
  const key = JSON.stringify(inputs);
  useEffect(() => {
    let worker: Worker | undefined;
    const wait = last.current.length > 0 ? SETTLES_MS : 0;
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL("./day.worker.ts", import.meta.url));
      } catch {
        setDone({ key, plans: null });
        return;
      }
      worker.onmessage = ({ data }: MessageEvent<Outlook[]>) => {
        last.current = data;
        setDone({ key, plans: data });
      };
      worker.onerror = () => setDone({ key, plans: null });
      worker.postMessage(JSON.parse(key));
    }, wait);
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [key]);
  if (done?.key !== key) return { status: "working", plans: last.current };
  return done.plans
    ? { status: "ready", plans: done.plans }
    : { status: "failed", plans: last.current };
}
