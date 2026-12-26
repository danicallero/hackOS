import {
  type DayInput,
  type DaySummary,
  simulateDays,
  teamsByQueues,
} from "@hackos/shared/judging-day";

/** H29: plays the judging outside the page and the server, so neither waits for it. */

export type DayMessage =
  | { progress: number }
  | { summary: DaySummary; teamsByQueues: [number, number][] };

const PROGRESS_EVERY_MS = 100;

self.onmessage = ({ data: input }: MessageEvent<DayInput>) => {
  const post = (message: DayMessage) => self.postMessage(message);
  const days = simulateDays(input);
  let step = days.next();
  let shownAt = 0;
  while (!step.done) {
    if (performance.now() - shownAt > PROGRESS_EVERY_MS) {
      shownAt = performance.now();
      post({ progress: step.value });
    }
    step = days.next();
  }
  post({ summary: step.value, teamsByQueues: [...teamsByQueues(input)] });
};
