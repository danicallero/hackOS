import { adviseDoors, type DayInput, type DoorAdvice } from "@hackos/shared/judging-day";

/** H34: how many teams should wait at each door, worked out outside the page. */

export type DoorsMessage = DoorAdvice[];

self.onmessage = ({ data: input }: MessageEvent<DayInput>) => {
  const steps = adviseDoors(input);
  let step = steps.next();
  while (!step.done) step = steps.next();
  self.postMessage(step.value satisfies DoorsMessage);
};
