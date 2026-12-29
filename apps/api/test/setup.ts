/**
 * Must run before any application import so config.ts picks these up; import app code lazily in
 * tests and helpers.
 */
import { TEST_DATABASE_URL } from "./test-env.js";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.WORKERS_INLINE = "false";

// A developer's .env must not make tests call, and pay for, a real translation provider (H50).
process.env.TRANSLATE_PROVIDER = "google";
process.env.GOOGLE_TRANSLATE_API_KEY = "";
process.env.LIBRETRANSLATE_URL = "";
process.env.LIBRETRANSLATE_API_KEY = "";

// Nor publish on real social accounts (#1420).
process.env.DISCORD_BOT_TOKEN = "";
process.env.DISCORD_API_URL = "http://127.0.0.1:9";
process.env.ZERNIO_API_KEY = "";
process.env.ZERNIO_PROFILE_ID = "";
process.env.ZERNIO_WEBHOOK_SECRET = "";
process.env.ZERNIO_API_URL = "http://127.0.0.1:9";

// #897
process.env.SSE_NAMESPACE = `test-${process.pid}`;

const concurrentPgClientQueryWarning =
  "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0.";

function failOnConcurrentPgClientQueryWarning(warning: Error): void {
  if (
    warning.name === "DeprecationWarning" &&
    warning.message.startsWith(concurrentPgClientQueryWarning)
  ) {
    throw warning;
  }
}

// Vitest may evaluate setup files more than once per worker, so install one listener.
if (
  !process
    .listeners("warning")
    .some((listener) => listener.name === "failOnConcurrentPgClientQueryWarning")
) {
  process.on("warning", failOnConcurrentPgClientQueryWarning);
}
