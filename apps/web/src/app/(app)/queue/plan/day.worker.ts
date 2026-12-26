import { type DayInput, judgingOutlook, type Outlook } from "@hackos/shared/judging-day";

/** H29: plays the judging outside the page and the server, so neither waits for it. */
self.onmessage = ({ data: inputs }: MessageEvent<DayInput[]>) => {
  self.postMessage(inputs.map((input) => judgingOutlook(input)) satisfies Outlook[]);
};
