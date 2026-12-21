/**
 * Suites run in parallel against one Valkey and flushdb between tests, which would wipe a sibling's
 * capability cache mid-test, so this suite takes logical DB 12 unless VALKEY_URL is set. Import first:
 * config.ts reads VALKEY_URL on import.
 */
process.env.VALKEY_URL = process.env.VALKEY_URL ?? "redis://localhost:6379/12";
