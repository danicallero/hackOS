import { migrate } from "../scripts/migrate.js";
import { buildApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db/pool.js";
import { startWorkers, stopQueues } from "./lib/queues.js";
import { drainAndClose } from "./lib/shutdown.js";
import { closeValkey } from "./lib/valkey.js";
import { deploymentBrand } from "./modules/brand/deployment.js";
import { startDiscordPresence } from "./modules/campaigns/social/index.js";
import { captureProcessCrashes } from "./runtime/logging.js";

// Keep direct `node dist/server.js` launches safe as well as Compose launches:
// the API must never expose routes against an unapplied schema (H10, H53, H54).
captureProcessCrashes();
await deploymentBrand();
await migrate();
const app = await buildApp();

let stopDiscordPresence = async () => {};
if (config.workersInline) {
  startWorkers();
  stopDiscordPresence = startDiscordPresence();
}

await app.listen({ port: config.PORT, host: config.HOST });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    app.log.info({ signal }, "draining before shutdown");
    // Last resort if a cleanup step hangs past the drain window.
    setTimeout(() => process.exit(1), config.SHUTDOWN_DRAIN_TIMEOUT_MS + 5_000).unref();
    let failed = false;
    const step = async (name: string, run: () => Promise<unknown>) => {
      try {
        await run();
      } catch (err) {
        failed = true;
        app.log.error({ err, step: name }, "shutdown step failed");
      }
    };
    // Rolling deploys stop the old replica only after its successor is
    // healthy; draining lets its in-flight work finish there (#1327).
    await step("drain", () =>
      drainAndClose(app, {
        drainTimeoutMs: config.SHUTDOWN_DRAIN_TIMEOUT_MS,
        sseSpreadMs: config.SSE_DRAIN_SPREAD_MS,
      }),
    );
    await step("discord", stopDiscordPresence);
    await step("queues", stopQueues);
    await step("valkey", closeValkey);
    await step("postgres", () => pool.end());
    process.exit(failed ? 1 : 0);
  });
}
