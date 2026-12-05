import { type Processor, Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { config } from "../config.js";
import { captureError } from "./logging.js";
import { jobFailures } from "./metrics.js";

/**
 * BullMQ scaffolding (plan/01: API = Fastify + BullMQ over Valkey).
 *
 * Modules declare queues + processors via `registerWorker`. In dev/test the
 * API process runs them inline (config.workersInline); in production the
 * dedicated worker entrypoint (src/worker.ts) runs them in a separate
 * container so heavy jobs never degrade request latency (plan/07 §2).
 *
 * Background processes expected here (plan/07 §5): queue pump, confirmation
 * expirer, scheduled-visibility publisher, notification dispatcher.
 */

/** BullMQ requires commands to wait across transient disconnects. Keep this
 * isolated from the fail-fast API/cache/SSE clients in valkey.ts (#535). */
export const BULLMQ_CONNECTION_OPTS = { maxRetriesPerRequest: null } as const;

const connection = () => new Redis(config.VALKEY_URL, BULLMQ_CONNECTION_OPTS);

const queues = new Map<string, Queue>();
const processors = new Map<string, Processor>();
const workers: Worker[] = [];

export function getQueue(name: string): Queue {
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, { connection: connection() });
    queues.set(name, q);
  }
  return q;
}

/** Declare the processor for a queue. Actual Workers start via startWorkers(). */
export function registerWorker(name: string, processor: Processor): void {
  if (processors.has(name)) throw new Error(`Worker already registered for queue "${name}"`);
  processors.set(name, processor);
}

export function startWorkers(): void {
  for (const [name, processor] of processors) {
    const worker = new Worker(name, processor, { connection: connection() });
    // Most jobs are removed on failure, so the failed set alone misses them (#539).
    worker.on("failed", (job, err) => {
      jobFailures.inc({ queue: name });
      captureError("worker", err, { queue: name, jobId: job?.id });
    });
    worker.on("error", (err) => captureError("worker", err, { queue: name }));
    workers.push(worker);
  }
}

export function registeredQueueNames(): string[] {
  return [...processors.keys()];
}

export async function stopQueues(): Promise<void> {
  await Promise.allSettled([
    ...workers.map((w) => w.close()),
    ...[...queues.values()].map((q) => q.close()),
  ]);
  workers.length = 0;
  queues.clear();
  processors.clear();
}
