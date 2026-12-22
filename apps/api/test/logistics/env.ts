/**
 * Must be the first import: suites share one Valkey and flushdb in parallel, so each claims its
 * own logical DB before config.ts reads VALKEY_URL.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/13";
