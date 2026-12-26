"use client";

import type { DayInput, DoorAdvice } from "@hackos/shared/judging-day";
import { useEffect, useRef, useState } from "react";
import type { DoorsMessage } from "./doors.worker";

/** Typing a number of two digits is one change. */
const SETTLES_MS = 400;

type Advice = Map<number, DoorAdvice>;

/** What the places at the door, the thing being advised, and the clock do not change. */
const keyOf = (inputs: DayInput[]) =>
  JSON.stringify(
    inputs.map(({ queues, teams, sharedPeople, ...plan }) => [
      plan,
      teams.length,
      sharedPeople.length,
      queues.map((queue) => [
        queue.id,
        queue.teams,
        queue.presentationMinutes,
        queue.preparationMinutes,
        queue.rooms.length,
      ]),
    ]),
  );

/** One answer per plan. The last ones stay while the next are worked out. */
export function useDoorAdvice(inputs: DayInput[], enabled: boolean): Advice[] {
  const [advice, setAdvice] = useState<Advice[]>([]);
  const latest = useRef(inputs);
  latest.current = inputs;
  const key = enabled ? keyOf(inputs) : null;
  useEffect(() => {
    if (key === null) return;
    const workers: Worker[] = [];
    const timer = setTimeout(() => {
      const answers: Advice[] = [];
      let left = latest.current.length;
      latest.current.forEach((input, index) => {
        const worker = new Worker(new URL("./doors.worker.ts", import.meta.url));
        workers.push(worker);
        worker.onmessage = ({ data }: MessageEvent<DoorsMessage>) => {
          worker.terminate();
          answers[index] = new Map(data.map((own) => [own.id, own]));
          left -= 1;
          if (left === 0) setAdvice(answers);
        };
        worker.postMessage(input);
      });
    }, SETTLES_MS);
    return () => {
      clearTimeout(timer);
      for (const worker of workers) worker.terminate();
    };
  }, [key]);
  return advice;
}
