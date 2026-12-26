import { tmpdir } from "node:os";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { hyperframesEngine } from "./hyperframes.js";
import { readWorkerConfig } from "./worker/config.js";
import { startRenderWorker, type WorkerLog } from "./worker/server.js";

const log: WorkerLog = (message, data) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), msg: message, ...data }));

try {
  const config = readWorkerConfig(process.env);
  // The engine's processes inherit the environment, and none of them needs it.
  delete process.env.RENDER_SECRET;
  const worker = await startRenderWorker({
    ...config,
    engine: hyperframesEngine,
    brand: HACKUDC_2027,
    workDir: tmpdir(),
    log,
    onStuck(pids) {
      log("could not stop some processes; exiting so the container starts again", { pids });
      void worker.close().then(() => process.exit(1));
    },
  });
  log("listening", { port: worker.port });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      log("stopping", { signal });
      void worker.close().then(() => process.exit());
    });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
