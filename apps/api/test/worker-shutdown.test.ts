import { afterEach, expect, it } from "vitest";
import { getQueue, registerWorker, startWorkers, stopQueues } from "../src/lib/queues.js";

afterEach(stopQueues);

/** #1420: a render takes longer than the container's grace period to stop. */
it("tells a long job that its worker is stopping, and lets the others finish", async () => {
  const events: string[] = [];
  registerWorker("shutdown-long", async (_job, _token, signal) => {
    events.push("long started");
    await new Promise((resolve) => signal?.addEventListener("abort", resolve));
    events.push("long handed back");
  });
  registerWorker("shutdown-short", async () => {
    events.push("short started");
    await new Promise((resolve) => setTimeout(resolve, 300));
    events.push("short finished");
  });
  const once = { removeOnComplete: true, removeOnFail: true };
  await getQueue("shutdown-long").add("job", {}, once);
  await getQueue("shutdown-short").add("job", {}, once);
  startWorkers();
  await expect.poll(() => events.length, { timeout: 5000 }).toBe(2);
  await stopQueues();
  expect(events.slice(2)).toEqual(["long handed back", "short finished"]);
});
