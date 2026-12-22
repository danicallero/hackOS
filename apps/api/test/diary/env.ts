/**
 * MUST be the first import of every diary test: a flush-isolated Valkey DB for the scan rate-limit
 * counters.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/6";
