import type { CampaignBatchFile, CampaignBatchManifest } from "@hackos/shared/campaign-render";
import type { BatchEvent } from "./batch.js";

const PERCENT_STEP = 10;

/** One line per change, so it reads the same in a terminal and in a log. */
export function progressReporter(write: (line: string) => void): (event: BatchEvent) => void {
  const shown = new Map<string, number>();
  return (event) => {
    const { file } = event;
    if (event.type === "progress") {
      const step = Math.floor(event.percent / PERCENT_STEP);
      if (step <= (shown.get(file) ?? 0)) return;
      shown.set(file, step);
    } else {
      shown.delete(file);
    }
    write(`[${event.done}/${event.total}] ${file}: ${describe(event)}`);
  };
}

function describe(event: BatchEvent): string {
  const elapsed = seconds(event.elapsedMs / 1000);
  switch (event.type) {
    case "started":
      return "rendering";
    case "progress":
      return `${Math.floor(event.percent)}% (${elapsed})`;
    case "retrying":
      return `failed, trying once more (${elapsed}): ${event.error}`;
    case "finished":
      return `${describeOutcome(event.outcome)} (${elapsed})`;
  }
}

function describeOutcome(outcome: CampaignBatchFile): string {
  if (outcome.status === "rendered") return `done, ${kilobytes(outcome.result.bytes)}`;
  return outcome.error ? `${outcome.status}: ${outcome.error}` : outcome.status;
}

export function summary({ totals, startedAt, finishedAt }: CampaignBatchManifest): string {
  const elapsed = seconds((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000);
  const problems = (["failed", "canceled"] as const)
    .filter((status) => totals[status] > 0)
    .map((status) => `, ${totals[status]} ${status}`);
  return `${totals.rendered} of ${totals.files} files rendered${problems.join("")} in ${elapsed}`;
}

const seconds = (value: number) => `${Math.round(value)} s`;
const kilobytes = (bytes: number) => `${Math.ceil(bytes / 1024)} KB`;
