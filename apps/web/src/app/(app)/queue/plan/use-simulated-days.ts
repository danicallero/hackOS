"use client";

import type { DayInput, DaySummary } from "@hackos/shared/judging-day";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DayMessage } from "./day.worker";

export interface SimulatedPlan {
  summary: DaySummary;
  teamsByQueues: [number, number][];
}

type State =
  | { status: "idle" | "failed" }
  | { status: "running"; progress: number }
  /** `key` is the plan it was run for. */
  | { status: "done"; key: string; plans: SimulatedPlan[] };

const startWorker = () => new Worker(new URL("./day.worker.ts", import.meta.url));

/** Each plan runs in its own worker, all at once. */
export function useSimulatedDays() {
  const [state, setState] = useState<State>({ status: "idle" });
  const workers = useRef<Worker[]>([]);

  const stop = useCallback(() => {
    for (const worker of workers.current) worker.terminate();
    workers.current = [];
  }, []);
  useEffect(() => stop, [stop]);

  const run = useCallback(
    (key: string, inputs: DayInput[]) => {
      stop();
      setState({ status: "running", progress: 0 });
      const progress = inputs.map(() => 0);
      const plans: SimulatedPlan[] = [];
      let left = inputs.length;
      const fail = () => {
        stop();
        setState({ status: "failed" });
      };
      try {
        workers.current = inputs.map((input, index) => {
          const worker = startWorker();
          worker.onerror = fail;
          worker.onmessage = ({ data }: MessageEvent<DayMessage>) => {
            if ("progress" in data) {
              progress[index] = data.progress;
              setState({ status: "running", progress: Math.min(...progress) });
              return;
            }
            plans[index] = data;
            progress[index] = 1;
            left -= 1;
            if (left > 0) return;
            stop();
            setState({ status: "done", key, plans });
          };
          worker.postMessage(input);
          return worker;
        });
      } catch {
        fail();
      }
    },
    [stop],
  );

  const cancel = useCallback(() => {
    stop();
    setState({ status: "idle" });
  }, [stop]);

  return { state, run, cancel };
}
