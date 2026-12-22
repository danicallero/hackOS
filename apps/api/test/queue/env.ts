/**
 * MUST be the first import of every test/queue/*.test.ts file: config.ts reads VALKEY_URL
 * on first import. The queue suite uses its own Valkey logical database because another
 * suite's `flushdb()` on a shared one wipes its capability cache and SSE counters mid-test.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/14";
